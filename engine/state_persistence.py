"""
Durable learning state for the recommendation engine.

The engine keeps what it has LEARNED in memory: the shared LinUCB model,
each user's context (acceptance rates, preferences) and dismissal streaks.
On a host that restarts or sleeps that would be lost, silently resetting the
"personalised" part of the product. This module snapshots exactly that
learned state to MongoDB - through the Node API, so the engine needs no
database driver or credentials of its own - and restores it at start-up.

Raw activities are deliberately NOT stored: Node re-sends them on every
request, so they are always fresh and storing them would only duplicate data.

Integrity: pickle is only safe for data you produced yourself, so every
snapshot is signed with HMAC-SHA256 using ENGINE_SHARED_SECRET and verified
BEFORE it is unpickled. Someone with write access to the database alone
cannot forge a snapshot. With no secret configured (local development)
persistence is disabled rather than running unsigned.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import pickle
import sys
import threading
import time
import urllib.error
import urllib.request

MAX_BLOB_BYTES = 6 * 1024 * 1024  # stay well under Mongo's 16 MB document limit
LEARNED_FIELDS = ("_ctx", "_dismissal_streak", "_linucb_model", "_created_at")


def _log(msg: str) -> None:
    sys.stderr.write(f"[state] {msg}\n")


def serialize(store, secret: str) -> dict:
    """Returns {"blob": base64 str, "signature": hex str} for the learned fields."""
    payload = {name: getattr(store, name) for name in LEARNED_FIELDS}
    raw = pickle.dumps(payload, protocol=pickle.HIGHEST_PROTOCOL)
    if len(raw) > MAX_BLOB_BYTES:
        raise ValueError(f"snapshot is {len(raw)} bytes, over the {MAX_BLOB_BYTES} limit")
    sig = hmac.new(secret.encode("utf-8"), raw, hashlib.sha256).hexdigest()
    return {"blob": base64.b64encode(raw).decode("ascii"), "signature": sig}


def restore(store, snapshot: dict, secret: str) -> bool:
    """Verifies the signature, then loads learned fields into `store`.
    Returns False (and changes nothing) if the snapshot is missing or invalid."""
    try:
        raw = base64.b64decode(snapshot["blob"], validate=True)
        expected = hmac.new(secret.encode("utf-8"), raw, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, str(snapshot.get("signature", ""))):
            _log("REJECTED snapshot: signature mismatch (wrong secret or tampered data)")
            return False
        payload = pickle.loads(raw)  # noqa: S301 - authenticated above
        for name in LEARNED_FIELDS:
            if name in payload:
                setattr(store, name, payload[name])
        return True
    except Exception as exc:  # corrupt / incompatible snapshot must never stop the engine
        _log(f"could not restore snapshot, starting fresh: {exc}")
        return False


# ONE lock for all learned state. The HTTP server is multi-threaded and the
# dashboard, calculator and insights pages often ask for recommendations at the
# same moment; without this, two threads could update the same LinUCB matrices
# or snapshot the store mid-update. Requests are fast, so serialising is cheap.
STATE_LOCK = threading.RLock()


class SnapshotClient:
    """Talks to the Node API's /engine/state endpoints."""

    def __init__(self, base_url: str, secret: str, timeout: float = 20.0):
        self.url = f"{base_url.rstrip('/')}/api/v1/engine/state"
        self.secret = secret
        self.timeout = timeout

    def _request(self, method: str, body: dict | None = None):
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(self.url, data=data, method=method, headers={
            "Content-Type": "application/json", "X-Engine-Secret": self.secret,
        })
        with urllib.request.urlopen(req, timeout=self.timeout) as resp:
            return json.loads(resp.read().decode("utf-8") or "{}")

    def load(self):
        return (self._request("GET") or {}).get("data")

    def save(self, snapshot: dict):
        self._request("PUT", snapshot)


class Persister:
    """Restores state in the background at boot, then saves it periodically
    (only when something changed) and once more on shutdown."""

    def __init__(self, store, client: SnapshotClient, secret: str, interval_s: int = 120):
        self.store, self.client, self.secret, self.interval_s = store, client, secret, interval_s
        self._dirty = False
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self.restored = False

    def mark_dirty(self) -> None:
        self._dirty = True

    def _restore_with_retries(self) -> None:
        # The API may itself still be waking up (free hosts sleep) - keep trying.
        for attempt, delay in enumerate((0, 5, 15, 30, 60, 120), start=1):
            if self._stop.wait(delay):
                return
            try:
                snap = self.client.load()
                if not snap:
                    _log("no saved state yet - starting fresh")
                    return
                with STATE_LOCK:
                    self.restored = restore(self.store, snap, self.secret)
                if self.restored:
                    _log(f"restored learned state ({len(snap['blob']) // 1024} KB base64)")
                return
            except Exception as exc:
                _log(f"restore attempt {attempt} failed: {exc}")
        _log("giving up restoring state; engine continues with a fresh model")

    def save_now(self) -> bool:
        with self._lock:
            if not self._dirty:
                return False
            try:
                with STATE_LOCK:
                    snap = serialize(self.store, self.secret)
                self.client.save(snap)
                self._dirty = False
                return True
            except Exception as exc:
                _log(f"save failed (will retry): {exc}")
                return False

    def _loop(self) -> None:
        self._restore_with_retries()
        while not self._stop.wait(self.interval_s):
            self.save_now()

    def start(self) -> None:
        threading.Thread(target=self._loop, name="state-persister", daemon=True).start()

    def stop(self) -> None:
        self._stop.set()
        self.save_now()
