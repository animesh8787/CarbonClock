"""
engine_server.py — production-shaped HTTP wrapper around the recommendation
engine, distinct from demo_server.py in one crucial way: this file takes
REAL activity data in the request body (sent by the Node backend, sourced
from real logged CarbonActivity documents in MongoDB) and calls the REAL
Carbon Calculator over HTTP. There is no seeded/synthetic data anywhere in
this file — seed_demo_activities() from orchestrator.py is never imported.

Stdlib only for the HTTP layer itself — no `pip install requests` needed
(NodeCarbonCalculationClient below uses urllib.request instead). `numpy` IS
still required, because `orchestrator.py` imports `linucb.py` at module load
time regardless of whether a LinUCB model is actually supplied at runtime.
If numpy isn't already installed: `pip install numpy --break-system-packages`.

STATEFUL, not a fresh calculation per request. This process holds ONE
`InMemoryUserStore` (see orchestrator.py) alive in memory for its entire
lifetime, which is what makes the feedback loop real rather than
decorative: accepting or dismissing a recommendation calls
`store.record_feedback()`, which updates a LinUCB arm weight shared across
every user, and adjusts that user's UserContext (acceptance rate,
dismissal streak, disabled categories). The NEXT call to
`store.get_recommendations()` for any user reflects that update. This
state lives only in this process's memory — restarting engine_server.py
resets it. That's an explicit, stated limitation, not an oversight: a real
production deployment would back this with the Postgres schema already
sketched in 03-database-schema.sql instead of a Python dict.

Run:
    python3 engine_server.py
    (reads NODE_BACKEND_URL and ENGINE_SHARED_SECRET from engine/.env)

Endpoints:
    POST /recommendations
        Body: { "user_id", "account_age_days", "region_code", "activities": [...] }
        Runs the real pipeline for this user against their current (Node-supplied)
        activity history and returns ranked recommendations with the full field
        set the engine computes - id, title, body, category, saved_kg_co2e,
        percent_reduction, difficulty, tradeoff_note, confidence,
        weekly_kg_projection, monthly_kg_projection.

    POST /recommendations/feedback
        Body: { "user_id", "notification_id", "event_type" }
        event_type is one of: accepted | dismissed | ignored |
        partially_completed | behaviour_confirmed | behaviour_unchanged
        (see recommendation_engine.FeedbackType). notification_id must be
        an id returned from that user's MOST RECENT /recommendations call -
        the store only remembers the latest round per user, matching how
        the engine's own class docstring describes this working.
"""

import hmac
import json
import os
import sys
import threading
import time
import urllib.request
import urllib.error
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


def load_dotenv(path=".env"):
    """
    Tiny stdlib .env loader - no pip install needed. Reads KEY=VALUE lines
    from the given file (relative to this script's own folder, so it works
    no matter which directory you launch python from) and sets them into
    os.environ, WITHOUT overwriting a variable if it was already set some
    other way (e.g. via `set`/`export`/`setx`). This means you can just put
    values in engine/.env and run `python engine_server.py` directly - no
    `export $(cat .env | xargs)` on Mac/Linux, no `set` on Windows cmd, no
    Invoke-RestMethod gymnastics needed.
    """
    env_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), path)
    if not os.path.exists(env_path):
        return
    with open(env_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value


load_dotenv()

from recommendation_engine import (
    Activity,
    Category,
    CarbonEstimate,
    EmissionFactor,
    FeedbackType,
)
from orchestrator import InMemoryUserStore
from state_persistence import STATE_LOCK

NODE_BACKEND_URL = os.environ.get("NODE_BACKEND_URL", "http://localhost:5000").rstrip("/")
ENGINE_SHARED_SECRET = os.environ.get("ENGINE_SHARED_SECRET", "")
# Hosting platforms (Render, Railway, Fly...) inject PORT; ENGINE_PORT wins locally.
PORT = int(os.environ.get("ENGINE_PORT") or os.environ.get("PORT") or "8421")

if not ENGINE_SHARED_SECRET:
    print(
        "[engine_server] WARNING: ENGINE_SHARED_SECRET is empty. "
        "Check that engine/.env exists and has that line set - "
        "calls to the Node backend will be rejected without it.",
        file=sys.stderr,
    )

CATEGORY_MAP = {
    "transportation": Category.TRANSPORT,
    "transport": Category.TRANSPORT,
    "electricity": Category.ELECTRICITY,
    "cooking_fuel": Category.ELECTRICITY,  # home energy (LPG / PNG cooking)
    "food": Category.FOOD,
    "consumption": Category.SHOPPING,
    "shopping": Category.SHOPPING,
    "water": Category.WATER,
    "waste": Category.WASTE,
    "lifestyle": Category.LIFESTYLE,
}

VALID_FEEDBACK_TYPES = {t.value for t in FeedbackType}

# ONE store, created once, alive for the life of this process. This is what
# makes record_feedback() meaningfully affect future get_recommendations()
# calls - see the module docstring above.
STORE = InMemoryUserStore()

# Durable learning state (see state_persistence.py). Disabled without a secret
# (local dev) or when ENGINE_PERSIST_STATE=0.
PERSISTER = None
if ENGINE_SHARED_SECRET and os.environ.get("ENGINE_PERSIST_STATE", "1") != "0":
    from state_persistence import Persister, SnapshotClient
    PERSISTER = Persister(
        STORE, SnapshotClient(NODE_BACKEND_URL, ENGINE_SHARED_SECRET), ENGINE_SHARED_SECRET,
        interval_s=int(os.environ.get("ENGINE_SNAPSHOT_SECONDS", "120")),
    )


# Local emission factors mirroring Backend/src/data/scientificEmissionFactors.js.
# These are ONLY used if the callback to Node fails (bad shared secret, Node
# restarting, network hiccup). Without this, one failed callback made the whole
# /recommendations call error out, Node fell back to its rule engine, and the
# UI reported "AI engine offline" - even though the engine was running fine.
# Degrading to local factors keeps the real LinUCB engine live during a demo.
LOCAL_FACTORS_KG_PER_UNIT = {
    "car_solo_commute": 0.170, "gasoline_car_commute": 0.170, "car_leisure_trip": 0.170,
    "diesel_car_commute": 0.168, "cng_car_commute": 0.134, "hybrid_car_commute": 0.102,
    "car_carpool_commute": 0.085, "two_wheeler_solo_commute": 0.051,
    "auto_rickshaw_commute": 0.064, "bus_commute": 0.096, "metro_commute": 0.03546,
    "local_train_travel": 0.03546, "train_journey": 0.03546, "ev_solo_commute": 0.107,
    "bicycle_commute": 0.0, "walk_commute": 0.0,
    "beef_or_lamb_cooked": 12.0, "beef_stew_cooked": 12.0, "beef_stir_fry_cooked": 12.0,
    "lamb_curry_cooked": 12.0, "processed_meat_cooked": 12.0, "daily_meat_consumption": 12.0,
    "pork_stir_fry_cooked": 1.2, "chicken_cooked": 1.2, "chicken_curry_cooked": 1.2,
    "grilled_fish_cooked": 1.0, "scrambled_eggs_cooked": 0.7, "paneer_curry_cooked": 2.1,
    "grated_cheese_used": 2.1, "dairy_yogurt_consumed": 2.1, "butter_used": 2.1,
    "cow_milk_consumed": 0.7, "lentil_curry_cooked": 0.35, "lentil_dal_cooked": 0.35,
    "chickpea_curry_cooked": 0.35, "tofu_stir_fry_cooked": 0.35, "oat_milk_consumed": 0.35,
    "soy_milk_consumed": 0.35, "local_seasonal_veg": 0.7, "imported_out_of_season_veg": 0.7,
    "coconut_yogurt_consumed": 0.35,
    # India-native keys (kg CO2e per serving / km / hour / use) - same numbers Node computes
    "mutton_curry_meal": 6.456, "dal_roti_sabzi_meal": 0.338, "rajma_chawal_meal": 0.591,
    "chicken_biryani_meal": 1.893, "veg_biryani_meal": 0.755, "chicken_curry_meal": 1.754,
    "egg_curry_meal": 0.971, "fish_curry_meal": 2.58, "beef_fry_meal": 4.302, "chole_meal": 0.09,
    "milk_glass": 0.8, "chaas_glass": 0.256, "aloo_paratha_breakfast": 0.621, "idli_breakfast": 0.382,
    "rice_katori": 0.225, "millet_roti": 0.068, "chai_cup": 0.266,
    "cab_ride": 0.170, "e_rickshaw_ride": 0.01575, "e_scooter_commute": 0.02025,
    "ac_hour_18c": 1.0125, "ac_hour_24c": 0.675, "standard_fan_hour": 0.0506, "bldc_fan_hour": 0.0189,
    "geyser_always_on_day": 2.025, "geyser_timer_day": 0.81, "desert_cooler_hour": 0.135,
    "lpg_open_pot_meal": 0.358, "lpg_pressure_cooker_meal": 0.269,
    "grid_household_day": 5.4, "rooftop_solar_household_day": 1.35, "long_hot_shower": 1.6875, "bucket_bath": 0.675,
    "food_delivery_order": 0.45, "home_tiffin_meal": 0.05,
}
LOCAL_CATEGORY_DEFAULT = 1.5


# Emission factors fetched from Node, shared by all requests (see estimate()).
_SHARED_FACTORS = {}   # (key, unit, region) -> (expires_at, per_unit_kg, factor_info, confidence)
_FAILED_KEYS = {}      # (key, unit, region) -> don't retry before this time
_FACTORS_GUARD = threading.Lock()
FACTOR_TTL_S = 3600
FAILED_RETRY_S = 60


class NodeCarbonCalculationClient:
    """Same protocol as recommendation_engine.HttpCarbonCalculationClient,
    implemented with urllib (stdlib) instead of requests, so this service
    needs no extra pip install. Calls the REAL Node backend's
    POST /api/v1/recommendations/preview — the endpoint backed by
    Backend/src/data/scientificEmissionFactors.js, not mock data."""

    def __init__(self, base_url: str, shared_secret: str = "", timeout_seconds: float = 5.0):
        self.base_url = base_url.rstrip("/")
        self.shared_secret = shared_secret
        self.timeout_seconds = timeout_seconds
        # (activity_key, unit, region) -> (per_unit_kg, factor_info, confidence)
        self._factor_cache = {}
        self._warned = set()

    def estimate(self, activity_key: str, quantity: float, unit: str,
                 region_code: str = "GLOBAL") -> CarbonEstimate:
        # The engine asks for the same (activity_key, unit, region) factor many
        # times while scoring candidates, and each call is a real HTTP
        # round-trip to Node. Without caching, a user with a month of history
        # produces dozens of redundant requests and the whole /recommendations
        # call can exceed the Node-side timeout - which surfaced to users as
        # "AI engine offline" precisely when they had enough data for it to be
        # useful. The factor for a given key/unit/region is constant within a
        # request, so caching it is safe and removes the stall entirely.
        # Quantity is applied linearly after the lookup.
        cache_key = (activity_key, unit, region_code)
        cached = self._factor_cache.get(cache_key)
        if cached is None:
            # Shared across requests (factors only change when the backend is
            # redeployed): most requests then make no callback at all, so each
            # one holds the engine for milliseconds, not seconds.
            with _FACTORS_GUARD:
                hit = _SHARED_FACTORS.get(cache_key)
                if hit and hit[0] > time.time():
                    cached = hit[1:]
                    self._factor_cache[cache_key] = cached
        if cached is not None:
            per_unit, factor_info, confidence = cached
            factor = EmissionFactor(
                factor_key=activity_key,
                unit=factor_info.get("unit", "kg_co2e_per_kg"),
                source=factor_info.get("source", "unknown"),
                version=factor_info.get("version", "unknown"),
                region_code=region_code,
            )
            return CarbonEstimate(
                activity_key=activity_key, quantity=quantity, unit=unit,
                co2e_kg=per_unit * quantity, emission_factor=factor,
                calculation_confidence=confidence,
            )

        body = json.dumps({
            "baseline_activity": activity_key,
            "baseline_quantity": quantity,
            "unit": unit,
            "region_code": region_code,
            "candidate_alternatives": [],
        }).encode("utf-8")

        headers = {"Content-Type": "application/json"}
        if self.shared_secret:
            headers["X-Engine-Secret"] = self.shared_secret

        req = urllib.request.Request(
            f"{self.base_url}/api/v1/recommendations/preview",
            data=body, headers=headers, method="POST",
        )
        try:
            with _FACTORS_GUARD:
                recently_failed = _FAILED_KEYS.get(cache_key, 0) > time.time()
            if recently_failed:
                # Node just failed for this key: don't wait another timeout,
                # use the local factor for the next minute.
                raise RuntimeError("callback failed recently - using local factor")
            with urllib.request.urlopen(req, timeout=self.timeout_seconds) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
        except Exception as e:
            with _FACTORS_GUARD:
                _FAILED_KEYS[cache_key] = max(_FAILED_KEYS.get(cache_key, 0), time.time() + FAILED_RETRY_S)
            # Degrade to local factors rather than failing the whole request.
            # Logged once per key so the console shows the real cause (most
            # often a mismatched ENGINE_SHARED_SECRET giving 401) without
            # flooding output.
            if cache_key not in self._warned:
                self._warned.add(cache_key)
                print(
                    f"[engine_server] Node callback failed for '{activity_key}' ({e}). "
                    f"Using local factor. If this is a 401, ENGINE_SHARED_SECRET in "
                    f"engine/.env must match Backend/.env exactly.",
                    file=sys.stderr,
                )
            per_unit = LOCAL_FACTORS_KG_PER_UNIT.get(activity_key, LOCAL_CATEGORY_DEFAULT)
            factor = EmissionFactor(
                factor_key=activity_key, unit="kg_co2e_per_unit",
                source="CarbonClock local factor table (Node callback unavailable)",
                version="local-fallback", region_code=region_code,
            )
            return CarbonEstimate(
                activity_key=activity_key, quantity=quantity, unit=unit,
                co2e_kg=per_unit * quantity, emission_factor=factor,
                calculation_confidence=0.75,
            )

        factor_info = payload.get("emission_factor", {})
        factor = EmissionFactor(
            factor_key=activity_key,
            unit=factor_info.get("unit", "kg_co2e_per_kg"),
            source=factor_info.get("source", "unknown"),
            version=factor_info.get("version", "unknown"),
            region_code=region_code,
        )
        co2e = payload["baseline_emissions_kg"]
        confidence = payload.get("calculation_confidence", 1.0)
        if quantity:
            self._factor_cache[cache_key] = (co2e / quantity, factor_info, confidence)
            with _FACTORS_GUARD:
                _SHARED_FACTORS[cache_key] = (time.time() + FACTOR_TTL_S, co2e / quantity, factor_info, confidence)
                _FAILED_KEYS.pop(cache_key, None)

        return CarbonEstimate(
            activity_key=activity_key,
            quantity=quantity,
            unit=unit,
            co2e_kg=co2e,
            emission_factor=factor,
            calculation_confidence=confidence,
        )


def parse_activities(raw_activities):
    """Real activities only - no seeding. Maps the Node backend's
    domain/subtype vocabulary onto Activity(category, subtype, quantity,
    unit, occurred_at). If a domain doesn't map cleanly, it's skipped rather
    than guessed."""
    activities = []
    for a in raw_activities:
        try:  # one malformed record is skipped, never allowed to empty the answer
            category = CATEGORY_MAP.get(a.get("category") or a.get("domain"))
            if category is None:
                continue
            quantity = float(a.get("quantity", 1))
            occurred_at = datetime.fromisoformat(a["occurred_at"].replace("Z", "+00:00"))
            # The engine compares against naive datetime.now() everywhere. Node
            # sends UTC with "Z", which made every comparison raise "can't compare
            # offset-naive and offset-aware datetimes" - so ANY logged activity
            # emptied the recommendations. Normalise to naive local time.
            if occurred_at.tzinfo is not None:
                occurred_at = occurred_at.astimezone().replace(tzinfo=None)
        except (KeyError, ValueError, TypeError, AttributeError):
            continue
        activities.append(Activity(
            user_id=a.get("user_id", "unknown"),
            category=category,
            subtype=a.get("subtype", "unknown"),
            quantity=quantity,
            unit=a.get("unit", "unit"),
            occurred_at=occurred_at,
        ))
    return activities


# --- Concurrency ------------------------------------------------------------
# ThreadingHTTPServer serves requests in parallel. The UI refreshes
# suggestions right after every log (often 2-3 requests for one user at the
# same instant), and each request REPLACES that user's activity list before
# scoring. Without a lock, one thread could score while another is rebuilding
# the list, or two feedback clicks could update the shared LinUCB matrices at
# once. One lock per user keeps that user's requests in order without making
# different users wait for each other; MODEL_LOCK serialises writes to the
# shared model (cheap: a rank-1 update).
_USER_LOCKS = {}
_USER_LOCKS_GUARD = threading.Lock()
MODEL_LOCK = threading.RLock()


def user_lock(user_id):
    with _USER_LOCKS_GUARD:
        lock = _USER_LOCKS.get(user_id)
        if lock is None:
            lock = _USER_LOCKS[user_id] = threading.RLock()
        return lock


def sync_user_activities(user_id: str, account_age_days: int, activities: list):
    """
    Node/MongoDB is the source of truth for WHAT was logged - this store
    should never accumulate its own duplicate copy across repeated calls.
    So on every request we replace this user's activity list with exactly
    what Node just sent, using the store's own public add_activity() method
    for insertion (only the reset step reaches into the store's internal
    dict directly, since InMemoryUserStore has no public "replace" method).

    What DOES persist across calls untouched is everything that represents
    accumulated feedback - UserContext, dismissal streaks, and the shared
    LinUCB model - which is exactly the state the feedback loop needs to
    carry forward.
    """
    STORE.ensure_user(user_id, account_age_days=account_age_days)
    STORE._activities[user_id] = []  # noqa: SLF001 - see docstring above
    for a in activities:
        STORE.add_activity(user_id, a)


MAX_BODY_BYTES = 2 * 1024 * 1024  # a year of one user's activities is well under 1 MB


class Handler(BaseHTTPRequestHandler):
    # A client that opens a connection and then goes quiet is dropped after
    # 15 s instead of holding a thread forever.
    timeout = 15

    def _send_json(self, status, payload):
        body = json.dumps(payload, default=str).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self):
        length = int(self.headers.get("Content-Length", 0) or 0)
        if length < 0 or length > MAX_BODY_BYTES:
            raise ValueError("request body too large")
        return json.loads(self.rfile.read(length) or b"{}")

    def do_OPTIONS(self):
        # Server-to-server only: no browser should ever call this service, so
        # we deliberately do not send any CORS allow headers.
        self.send_response(204)
        self.end_headers()

    def _authorized(self):
        """Inbound calls must carry the shared secret (constant-time compare).

        If ENGINE_SHARED_SECRET is unset (local development) everything is
        allowed and a warning was already printed at start-up.
        """
        if not ENGINE_SHARED_SECRET:
            return True
        provided = self.headers.get("X-Engine-Secret", "")
        return hmac.compare_digest(provided.encode("utf-8"), ENGINE_SHARED_SECRET.encode("utf-8"))

    def do_GET(self):
        if self.path == "/health":
            self._send_json(200, {"status": "ok"})  # no internal addresses on a public endpoint
        else:
            self._send_json(404, {"error": "not found"})

    def do_POST(self):
        if not self._authorized():
            self._send_json(401, {"error": "invalid or missing X-Engine-Secret"})
            return
        if PERSISTER:
            PERSISTER.mark_dirty()  # any POST may change learned state
        if self.path not in ("/recommendations", "/recommendations/feedback"):
            self._send_json(404, {"error": "not found"})
            return
        # Serialise every state-touching request (see state_persistence.STATE_LOCK)
        with STATE_LOCK:
            try:
                if self.path == "/recommendations":
                    self._handle_recommendations()
                else:
                    self._handle_feedback()
            except Exception as e:  # pragma: no cover - last line of defence: never drop the connection
                print(f"[engine_server] unhandled error on {self.path}: {e}", file=sys.stderr)
                try:
                    self._send_json(200 if self.path == "/recommendations" else 500,
                                    {"source": "linucb_engine", "recommendations": [], "error": "internal"})
                except Exception:
                    pass

    def _handle_recommendations(self):
        try:
            body = self._read_json_body()
        except (ValueError, json.JSONDecodeError):
            self._send_json(400, {"error": "invalid JSON body"})
            return

        user_id = body.get("user_id", "unknown")
        account_age_days = int(body.get("account_age_days", 0))
        region_code = body.get("region_code", "GLOBAL")
        raw_activities = body.get("activities", [])

        with user_lock(user_id):
            activities = parse_activities(raw_activities)
            sync_user_activities(user_id, account_age_days, activities)

            carbon_client = NodeCarbonCalculationClient(NODE_BACKEND_URL, ENGINE_SHARED_SECRET)

            try:
                notifications = STORE.get_recommendations(
                    user_id=user_id, carbon_client=carbon_client, region_code=region_code,
                )
            except Exception as e:
                # LAST RESORT: never return an error status for a recommendations
                # request. A non-200 here makes the Node bridge fall back to its
                # rule engine, which surfaces to the user as "AI engine offline" -
                # the exact failure this service exists to avoid. Retry once with a
                # clean per-user state (the usual cause is corrupt accumulated
                # state for one user, not a broken engine), and only then return an
                # empty-but-successful payload.
                print(f"[engine_server] get_recommendations failed for {user_id}: {e}", file=sys.stderr)
                try:
                    STORE._activities[user_id] = []  # noqa: SLF001
                    STORE.ensure_user(user_id, account_age_days=account_age_days)
                    for a in activities:
                        STORE.add_activity(user_id, a)
                    notifications = STORE.get_recommendations(
                        user_id=user_id, carbon_client=carbon_client, region_code=region_code,
                    )
                    print(f"[engine_server] recovered for {user_id} after state reset", file=sys.stderr)
                except Exception as e2:
                    print(f"[engine_server] retry also failed for {user_id}: {e2}", file=sys.stderr)
                    notifications = []

        # Never show a suggestion that claims "may save around 0.0 kg CO2e".
        # Some knowledge-base entries (e.g. laundry, showers) have no published
        # factor in the Node calculator, so their saving comes back as zero.
        # Those are dropped from the response; they stay in the store, so the
        # feedback loop and learning are unaffected. If EVERYTHING is zero
        # (cannot normally happen) we keep the list rather than return nothing.
        quantified = [n for n in notifications if (n.saved_kg_co2e or 0) > 0]
        if quantified:
            notifications = quantified

        profile = None
        try:
            from profile_confidence import compute_data_confidence
            profile = compute_data_confidence(user_id, activities, datetime.now())
        except Exception:  # pragma: no cover - profile is supplementary, never fatal
            pass

        result = {
            "source": "linucb_engine",  # distinguishes from the Node fallback rule engine
            "userId": user_id,
            "activityCount": len(activities),
            "profile": {
                "confidenceTier": profile.confidence_tier if profile else "cold",
                "overallConfidence": round(profile.overall_confidence, 3) if profile else 0,
                "activeDays": profile.active_days if profile else 0,
                "categoriesCovered": profile.categories_covered if profile else 0,
            },
            "recommendations": [
                {
                    "recommendationId": n.id,
                    # n.body is already the rendered human-readable explanation
                    # (render_explanation_text) - this is the real trace, not
                    # a placeholder.
                    "title": n.title,
                    "body": n.body,
                    "category": n.category,
                    "savedKgCo2e": round(n.saved_kg_co2e, 3) if n.saved_kg_co2e is not None else None,
                    "percentReduction": round(n.percent_reduction, 1) if n.percent_reduction is not None else None,
                    "difficulty": n.difficulty,
                    "tradeoffNote": n.tradeoff_note,
                    "confidence": round(n.confidence, 3),
                    "weeklyKgProjection": round(n.weekly_kg_projection, 3) if n.weekly_kg_projection is not None else None,
                    "monthlyKgProjection": round(n.monthly_kg_projection, 3) if n.monthly_kg_projection is not None else None,
                }
                for n in notifications
            ],
        }
        self._send_json(200, result)

    def _handle_feedback(self):
        try:
            body = self._read_json_body()
        except (ValueError, json.JSONDecodeError):
            self._send_json(400, {"error": "invalid JSON body"})
            return

        user_id = body.get("user_id")
        notification_id = body.get("notification_id")
        event_type_raw = body.get("event_type")

        if not all(v and isinstance(v, str) for v in (user_id, notification_id, event_type_raw)):
            self._send_json(400, {"error": "user_id, notification_id, and event_type are required"})
            return
        if event_type_raw not in VALID_FEEDBACK_TYPES:
            self._send_json(400, {
                "error": f"event_type must be one of {sorted(VALID_FEEDBACK_TYPES)}",
            })
            return

        with user_lock(user_id), MODEL_LOCK:
            recorded = False
            stale = False
            try:
                STORE.record_feedback(user_id, notification_id, FeedbackType(event_type_raw))
                recorded = True
            except KeyError:
                # The id isn't in this process's memory - almost always because the
                # engine restarted since the recommendation was shown, or the user
                # is acting on a list rendered before that restart. Rather than
                # rejecting the click (which surfaced as a confusing error on a
                # button the user legitimately pressed), regenerate this user's
                # recommendations so the id space is fresh, then retry once.
                try:
                    carbon_client = NodeCarbonCalculationClient(NODE_BACKEND_URL, ENGINE_SHARED_SECRET)
                    STORE.get_recommendations(
                        user_id=user_id, carbon_client=carbon_client, region_code="GLOBAL",
                    )
                    STORE.record_feedback(user_id, notification_id, FeedbackType(event_type_raw))
                    recorded = True
                except Exception:
                    stale = True
            except Exception as e:  # pragma: no cover - defensive
                self._send_json(500, {"error": str(e)})
                return

        if stale:
            # Never fail the user's click. Acknowledge honestly instead.
            self._send_json(200, {
                "success": True,
                "stale": True,
                "message": "Noted - that suggestion came from an earlier session, so it "
                           "won't influence future recommendations. Refresh for a current set.",
            })
            return

        self._send_json(200, {
            "success": True,
            "message": f"Recorded '{event_type_raw}' - this will influence future recommendations.",
        })

    def log_message(self, format, *args):
        sys.stderr.write("[engine_server] " + (format % args) + "\n")


def main():
    import signal

    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print(f"Recommendation engine server running on http://localhost:{PORT}")
    print(f"  -> calling Node carbon calculator at {NODE_BACKEND_URL}")
    print(f"  -> POST /recommendations with real activity data (no seeding)")
    print(f"  -> POST /recommendations/feedback closes the learning loop")
    if PERSISTER:
        print("  -> learned state is persisted to the database (restored at start-up)")
        PERSISTER.start()
    else:
        print("  -> learned state is in-memory only (set ENGINE_SHARED_SECRET to persist it)")

    def shutdown(*_):
        # Hosts send SIGTERM before stopping/restarting: save once, then exit.
        if PERSISTER:
            PERSISTER.stop()
        threading.Thread(target=server.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, shutdown)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        shutdown()
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
