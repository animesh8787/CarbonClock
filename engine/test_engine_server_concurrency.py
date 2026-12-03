"""
Concurrency test for the HTTP layer: the app refreshes suggestions right
after every log, so one user often sends several /recommendations calls at
the same instant, mixed with feedback clicks. None of them may fail, hang,
or return an empty set because another thread was rebuilding that user's
activity list.
"""
import json
import os
import threading
import unittest
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

os.environ.setdefault("NODE_BACKEND_URL", "http://127.0.0.1:9")  # callback refused -> local factor table

import engine_server  # noqa: E402
from http.server import ThreadingHTTPServer  # noqa: E402

SUBTYPES = [
    ("transportation", "petrol_car", 12, "km"), ("transportation", "two_wheeler", 6, "km"),
    ("electricity", "grid_electricity", 4, "kwh"), ("food", "mutton_curry_rice", 1, "unit"),
    ("food", "veg_thali", 2, "unit"), ("cooking_fuel", "lpg_cylinder", 1, "unit"),
    ("food", "chai", 3, "unit"), ("consumption", "clothing_item", 1, "unit"),
]


def activities(n, user):
    now = datetime.now(timezone.utc)
    out = []
    for i in range(n):
        dom, sub, q, unit = SUBTYPES[i % len(SUBTYPES)]
        out.append({"user_id": user, "category": dom, "subtype": sub, "quantity": q, "unit": unit,
                    "occurred_at": (now - timedelta(hours=i * 5)).isoformat().replace("+00:00", "Z")})
    return out


class EngineConcurrencyTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine_server.ENGINE_SHARED_SECRET = ""
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), engine_server.Handler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()

    def post(self, path, body):
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json"}, method="POST")
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.loads(r.read())

    def test_same_user_parallel_refreshes_while_data_changes(self):
        user = "concurrent-user"

        def call(i):
            # every request carries a DIFFERENT activity list, as if the user
            # kept logging between refreshes
            return self.post("/recommendations", {"user_id": user, "account_age_days": 20,
                                                  "region_code": "GLOBAL", "activities": activities(5 + i % 20, user)})

        with ThreadPoolExecutor(max_workers=16) as pool:
            results = list(pool.map(call, range(48)))
        self.assertTrue(all(s == 200 for s, _ in results))
        non_empty = [b for _, b in results if b.get("recommendations")]
        self.assertGreaterEqual(len(non_empty), 46, "suggestions went empty under parallel updates")

    def test_feedback_and_refresh_interleaved_across_users(self):
        users = [f"u{i}" for i in range(6)]
        first = {u: self.post("/recommendations", {"user_id": u, "account_age_days": 10,
                                                    "activities": activities(10, u)})[1] for u in users}

        def work(i):
            u = users[i % len(users)]
            recs = first[u].get("recommendations") or []
            if i % 2 and recs:
                rid = recs[i % len(recs)]["recommendationId"]
                return self.post("/recommendations/feedback", {"user_id": u, "notification_id": rid,
                                                               "event_type": "dismissed" if i % 4 == 1 else "accepted"})
            return self.post("/recommendations", {"user_id": u, "account_age_days": 10, "activities": activities(8 + i % 9, u)})

        with ThreadPoolExecutor(max_workers=12) as pool:
            results = list(pool.map(work, range(60)))
        self.assertTrue(all(s == 200 for s, _ in results), [s for s, _ in results])

    def test_garbage_input_never_breaks_the_server(self):
        bad = [{"user_id": "x", "activities": [{"category": "food", "subtype": "chai", "occurred_at": "not-a-date"}]},
               {"user_id": "x", "activities": [{"category": "nope"}]},
               {"user_id": "x", "account_age_days": 3, "activities": None or []}]
        for body in bad:
            status, _ = self.post("/recommendations", body)
            self.assertEqual(status, 200)
        status, body = self.post("/recommendations", {"user_id": "x", "activities": activities(6, "x")})
        self.assertEqual(status, 200)


if __name__ == "__main__":
    unittest.main()
