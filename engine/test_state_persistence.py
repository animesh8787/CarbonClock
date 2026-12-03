"""Learned-state persistence: round-trip, tamper rejection, dirty-only saves."""
import base64

import pytest

from orchestrator import InMemoryUserStore, MockCarbonCalculationClient, seed_demo_activities
from recommendation_engine import FeedbackType
from state_persistence import Persister, restore, serialize

SECRET = "unit-test-secret"


def trained_store():
    store = InMemoryUserStore()
    client = MockCarbonCalculationClient()
    for i in range(3):
        uid = f"user{i}"
        store.ensure_user(uid, account_age_days=45)
        for a in seed_demo_activities(uid, 45):
            store.add_activity(uid, a)
        recs = store.get_recommendations(uid, client)
        store.record_feedback(uid, recs[0].id, FeedbackType.ACCEPTED)
    return store


def test_round_trip_restores_what_was_learned():
    src = trained_store()
    snap = serialize(src, SECRET)

    fresh = InMemoryUserStore()
    assert restore(fresh, snap, SECRET) is True
    assert set(fresh._ctx) == set(src._ctx)  # noqa: SLF001
    for uid in src._ctx:  # noqa: SLF001
        assert fresh._ctx[uid].category_acceptance_rate == src._ctx[uid].category_acceptance_rate  # noqa: SLF001


def test_wrong_secret_is_rejected_and_state_untouched():
    snap = serialize(trained_store(), SECRET)
    fresh = InMemoryUserStore()
    assert restore(fresh, snap, "a-different-secret") is False
    assert fresh._ctx == {}  # noqa: SLF001


def test_tampered_blob_is_rejected_before_unpickling():
    snap = serialize(trained_store(), SECRET)
    raw = bytearray(base64.b64decode(snap["blob"]))
    raw[len(raw) // 2] ^= 0xFF
    forged = {"blob": base64.b64encode(bytes(raw)).decode(), "signature": snap["signature"]}
    fresh = InMemoryUserStore()
    assert restore(fresh, forged, SECRET) is False
    assert fresh._ctx == {}  # noqa: SLF001


@pytest.mark.parametrize("bad", [None, {}, {"blob": "!!!not base64!!!", "signature": "x"}, {"blob": "", "signature": ""}])
def test_garbage_snapshots_never_raise(bad):
    assert restore(InMemoryUserStore(), bad, SECRET) is False


class FakeClient:
    def __init__(self):
        self.saved = []

    def save(self, snap):
        self.saved.append(snap)


def test_persister_only_saves_when_something_changed():
    store, client = trained_store(), FakeClient()
    p = Persister(store, client, SECRET, interval_s=999)
    assert p.save_now() is False and client.saved == []  # nothing changed yet
    p.mark_dirty()
    assert p.save_now() is True and len(client.saved) == 1
    assert p.save_now() is False and len(client.saved) == 1  # dirty flag cleared


def test_failed_save_keeps_dirty_flag_so_it_retries():
    class Down:
        def save(self, snap):
            raise ConnectionError("api asleep")

    p = Persister(trained_store(), Down(), SECRET, interval_s=999)
    p.mark_dirty()
    assert p.save_now() is False
    assert p._dirty is True  # noqa: SLF001


def test_parse_activities_normalises_utc_timestamps_to_naive():
    """REGRESSION: Node sends '...Z' timestamps; aware datetimes crashed every
    comparison with datetime.now() and emptied recommendations."""
    import engine_server
    acts = engine_server.parse_activities([
        {"category": "transportation", "subtype": "car_solo_commute", "quantity": 18,
         "unit": "km", "occurred_at": "2026-11-27T08:00:00.000Z"},
    ])
    assert acts, "activity should parse"
    assert acts[0].occurred_at.tzinfo is None
