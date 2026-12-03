"""HTTP edge cases. Tests named bugNN assert the CORRECT behaviour and fail until fixed."""
import http.client
import json
import os
import threading
import unittest
from datetime import datetime, timezone
from http.server import ThreadingHTTPServer

os.environ.setdefault("NODE_BACKEND_URL", "http://127.0.0.1:9")

import engine_server  # noqa: E402

NOW = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
GOOD = {"category": "transportation", "subtype": "petrol_car", "quantity": 12, "unit": "km", "occurred_at": NOW}


class EngineEdgeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.old_secret = engine_server.ENGINE_SHARED_SECRET
        engine_server.ENGINE_SHARED_SECRET = "s3cret"
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), engine_server.Handler)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        engine_server.ENGINE_SHARED_SECRET = cls.old_secret

    def send(self, path, body=b"{}", secret="s3cret", method="POST", headers=None):
        c = http.client.HTTPConnection("127.0.0.1", self.server.server_address[1], timeout=600)
        h = {"X-Engine-Secret": secret} if secret is not None else {}
        h.update(headers or {})
        c.request(method, path, body if isinstance(body, bytes) else json.dumps(body).encode(), h)
        r = c.getresponse()
        return r.status, json.loads(r.read() or b"{}")

    def test_secret_is_required(self):
        for secret in (None, "", "s3cre", "s3cretx", "S3CRET"):
            self.assertEqual(self.send("/recommendations", secret=secret)[0], 401, secret)

    def test_unknown_routes_and_bad_bodies(self):
        self.assertEqual(self.send("/health", method="GET", secret=None)[0], 200)
        self.assertEqual(self.send("/nope")[0], 404)
        self.assertEqual(self.send("/recommendations", b"{bad")[0], 400)
        for length in ("-1", "abc", str(engine_server.MAX_BODY_BYTES + 1)):
            self.assertEqual(self.send("/recommendations", b"", headers={"Content-Length": length})[0], 400, length)
        self.assertEqual(self.send("/recommendations/feedback", {"user_id": "u"})[0], 400)
        self.assertEqual(self.send("/recommendations/feedback", {"user_id": "u", "notification_id": "n", "event_type": "x"})[0], 400)

    def test_brand_new_user_gets_an_answer(self):
        status, body = self.send("/recommendations", {"user_id": "fresh", "activities": []})
        self.assertEqual((status, body["activityCount"]), (200, 0))
        self.assertNotIn("error", body)

    def test_bug19_one_bad_activity_does_not_empty_the_whole_answer(self):
        for i, bad in enumerate(({**GOOD, "quantity": "abc"}, {**GOOD, "occurred_at": None}, {**GOOD, "quantity": None})):
            with self.subTest(bad=i):
                _, body = self.send("/recommendations", {"user_id": f"mix{i}", "activities": [GOOD, bad]})
                self.assertNotIn("error", body)
                self.assertEqual(body["activityCount"], 1)

    def test_bug20_wrongly_typed_feedback_is_400(self):
        status, _ = self.send("/recommendations/feedback", {"user_id": "u", "notification_id": "n", "event_type": ["a"]})
        self.assertEqual(status, 400)


if __name__ == "__main__":
    unittest.main()
