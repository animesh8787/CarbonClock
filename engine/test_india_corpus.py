"""India-native knowledge-base entries: present, well-formed, priced, and
reachable through the live HTTP engine without breaking anything."""
import json
import threading
import unittest
import urllib.request
from datetime import datetime, timedelta, timezone

import engine_server
from engine_server import LOCAL_FACTORS_KG_PER_UNIT
from http.server import ThreadingHTTPServer
from recommendations_data import RECOMMENDATIONS

INDIA = [r for r in RECOMMENDATIONS if r.id.startswith("IND-")]


class IndiaCorpusTest(unittest.TestCase):
    def test_there_are_twenty_plus_india_entries_with_unique_ids(self):
        self.assertGreaterEqual(len(INDIA), 20)
        ids = [r.id for r in RECOMMENDATIONS]
        self.assertEqual(len(ids), len(set(ids)))

    def test_every_india_entry_saves_carbon_with_the_mirrored_factors(self):
        for r in INDIA:
            with self.subTest(r.id):
                self.assertIn(r.baseline_activity_key, LOCAL_FACTORS_KG_PER_UNIT)
                self.assertIn(r.recommended_activity_key, LOCAL_FACTORS_KG_PER_UNIT)
                base = LOCAL_FACTORS_KG_PER_UNIT[r.baseline_activity_key] * r.default_quantity
                rec = LOCAL_FACTORS_KG_PER_UNIT[r.recommended_activity_key] * r.default_quantity
                self.assertGreater(base, rec, f"{r.title} would not reduce emissions")

    def test_cold_start_users_can_see_india_entries(self):
        self.assertGreaterEqual(sum(1 for r in INDIA if r.cold_start_eligible), 10)

    def test_live_engine_serves_india_suggestions_for_an_indian_profile(self):
        engine_server.ENGINE_SHARED_SECRET = ""
        srv = ThreadingHTTPServer(("127.0.0.1", 0), engine_server.Handler)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            now = datetime.now(timezone.utc)
            acts = [{"user_id": "in1", "category": c, "subtype": s, "quantity": q, "unit": u,
                     "occurred_at": (now - timedelta(days=i)).isoformat().replace("+00:00", "Z")}
                    for i, (c, s, q, u) in enumerate([
                        ("transportation", "cab_ride", 14, "km"), ("food", "mutton_curry_meal", 1, "unit"),
                        ("electricity", "grid_electricity", 6, "kwh"), ("transportation", "auto_rickshaw_commute", 4, "km"),
                        ("food", "chicken_biryani_meal", 1, "unit"), ("cooking_fuel", "lpg_cylinder", 1, "unit")] * 3)]
            seen = set()
            for _ in range(6):  # LinUCB explores; over a few calls India entries must appear
                req = urllib.request.Request(f"http://127.0.0.1:{srv.server_address[1]}/recommendations",
                                             data=json.dumps({"user_id": "in1", "account_age_days": 30, "activities": acts}).encode(),
                                             headers={"Content-Type": "application/json"}, method="POST")
                with urllib.request.urlopen(req, timeout=30) as r:
                    self.assertEqual(r.status, 200)
                    body = json.loads(r.read())
                seen |= {x["title"] for x in body["recommendations"]}
            india_titles = {r.title for r in INDIA}
            self.assertTrue(seen & india_titles, f"no India entry surfaced: {sorted(seen)}")
        finally:
            srv.shutdown()


if __name__ == "__main__":
    unittest.main()
