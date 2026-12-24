"""Run from the H5 root with python -B -m unittest -v server.test_contract.

Uses an isolated, real loopback HTTP service, including the API's lifespan.
The only direct process hooks are for clock expiry, simulated privileged access
and callback verification. Nothing from the service's memory is printed.
"""
import gzip
import hashlib
import hmac
import http.client
import json
import socket
import threading
import time
import unittest
from datetime import UTC, datetime, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from uuid import UUID

import uvicorn

from server import main

FIXTURE = ["小风", "2001-08", "青穗街道", "兼职", "不确定", "时间待定", "无经验"]


def consent(**changes):
    return {"source_channel": "poster", "consent": True, "consent_version": "h5-v1",
            "consent_at": datetime.now(UTC).isoformat(), **changes}


class Contract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        sock = socket.socket()
        sock.bind(("127.0.0.1", 0))
        cls.port = sock.getsockname()[1]
        service = uvicorn.Server(uvicorn.Config(main.app, access_log=False, log_level="critical"))
        worker = threading.Thread(target=service.run, kwargs={"sockets": [sock]}, daemon=True)
        worker.start()

        def close():
            service.should_exit = True
            worker.join(5)
            sock.close()

        cls.addClassCleanup(close)
        for _ in range(200):
            if service.started:
                return
            time.sleep(0.02)
        raise RuntimeError("loopback service did not start")

    def setUp(self):
        self.key = None

    def call(self, method, route, body=None, status=200, headers=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        request_headers = {"Content-Type": "application/json", **(headers or {})}
        if self.key:
            request_headers["X-Session-Token"] = self.key
        try:
            connection.request(method, "/api/v1" + route,
                               None if body is None else json.dumps(body).encode(), request_headers)
            response = connection.getresponse()
            raw = response.read()
            self.assertEqual(response.status, status)
            self.assertIn("no-store", response.getheader("Cache-Control", ""))
            self.assertIn("connect-src 'self'", response.getheader("Content-Security-Policy", ""))
            if self.key:
                self.assertFalse(self.key.encode() in raw)
            if response.getheader("X-Session-Token"):
                self.assertEqual((route, method, status), ("/agent/sessions", "POST", 200))
                self.key = response.getheader("X-Session-Token")
                self.assertFalse(self.key.encode() in raw)
            result = json.loads(raw)
            if status >= 400:
                self.assertEqual(set(result), {"code", "message"})
            return result
        finally:
            connection.close()

    def start(self, channel="poster"):
        self.key = None
        result = self.call("POST", "/agent/sessions", consent(source_channel=channel))
        self.assertTrue(self.key)
        self.route = "/agent/sessions/" + str(UUID(result["session_id"])) + "/messages"
        return self.call("GET", "/me")

    def say(self, text, status=200):
        return self.call("POST", self.route, {"text": text}, status)

    def fill(self):
        self.start()
        for i, option in enumerate(FIXTURE):
            state = self.say(option)
            self.assertEqual(state["values"], FIXTURE[:i+1])
            self.assertEqual(state["progress"]["done"], i + 1)
            self.assertEqual(state["progress"]["total"], 7)
            self.assertLessEqual(len(state["history"]), 14)
        self.assertEqual(state["actions"], ["show_stations"])
        return state

    def test_01_consent_gate(self):
        before = len(main.SESSIONS)
        for changes, expected in [
            ({"consent": False}, 403), ({"consent": 1}, 422), ({"consent": "true"}, 422),
            ({"consent_version": "old"}, 422), ({"consent_at": "2024-01-01T01:00:00"}, 422),
            ({"consent_at": "2024-01-01T01:00:00Z"}, 422),
            ({"consent_at": (datetime.now(UTC) + timedelta(hours=1)).isoformat()}, 422),
            ({"consent_at": 42}, 422), ({"source_channel": "x"}, 422), ({"extra": "x"}, 422),
        ]:
            self.call("POST", "/agent/sessions", consent(**changes), expected)
        self.assertEqual(before, len(main.SESSIONS))
        for method, route, body in [
            ("GET", "/me", None), ("GET", "/me/export", None), ("DELETE", "/me", None),
            ("PATCH", "/me", {"field": "area_text", "value": "蒲帆街道"}),
            ("POST", "/bookings", {"station_id": "s1", "slot_start": "demo"}),
            ("DELETE", "/bookings", None),
        ]:
            self.call(method, route, body, 401)
        for channel in ("poster", "link", "campus"):
            candidate = self.start(channel)["candidate"]
            self.assertEqual(candidate["source_channel"], channel)
            self.assertEqual(candidate["consent_version"], "h5-v1")
            self.assertEqual(datetime.fromisoformat(candidate["retention_until"]) -
                             datetime.fromisoformat(candidate["created_at"]), timedelta(minutes=30))

    def test_02_safe_errors_and_isolation(self):
        self.start()
        old = self.route
        self.start()
        self.call("POST", old, {"text": "小风"}, 403)
        self.call("PATCH", "/me", {"field": "birth_ym", "value": "2001-08"}, 409)
        for text in ["SYNTHETIC-NOT-ALLOWED", "<b>SYNTHETIC</b>", "Z" * 130]:
            self.assertNotIn(text, str(self.say(text, 422)))
            self.assertNotIn(text, str(self.call("GET", "/me/export")))
        self.call("POST", self.route, {"text": "小风"}, 415, {"Content-Type": "text/plain"})
        self.call("POST", self.route, {"text": "x" * 5000}, 413)
        self.call("POST", "/bookings", {"station_id": "s1", "slot_start": "demo"}, 409)
        self.assertEqual(self.call("GET", "/me")["values"], [])

    def test_03_flow_contract_handoff_policy_and_resume(self):
        state = self.start()
        self.assertEqual(state["quick_replies"], ["小风", "阿屿", "小棠"])
        state = self.say("到站带什么")
        self.assertTrue(all(state["policy"].get(k) for k in ["title", "version", "answer", "disclaimer"]))
        self.assertIn("handoff", self.say("转人工")["actions"])
        self.assertEqual(self.say("小风")["progress"]["done"], 1)
        self.assertEqual(self.call("GET", "/me")["values"], ["小风"])
        state = self.fill()
        c = state["candidate"]
        self.assertEqual(c["job_type"], "parttime")
        self.assertIsNone(c["has_ebike"])
        self.assertIsNone(c["phone_token"])
        self.assertEqual(c["status"], "complete")
        self.assertTrue(c["name_token"].startswith("syn_"))
        self.assertNotIn("小风", str(c))
        self.assertEqual(c["health_cert"], "unknown")
        self.assertEqual([x["open_quota"] for x in state["stations"]], [3, 2, 0])
        self.assertEqual([len(x["slots"]) for x in state["stations"]], [3, 2, 0])
        self.say("小棠", 409)

    def test_04_booking_idempotence_atomic_replace_cancel_rights(self):
        first, other, sold = self.fill()["stations"]
        data = {"station_id": first["id"], "slot_start": first["slots"][0]}
        self.call("DELETE", "/bookings", status=409)
        original = self.call("POST", "/bookings", data)
        self.assertIn("booking_confirmed", original["actions"])
        self.assertEqual(self.call("POST", "/bookings", data), original)
        for patch, expected in [
            ({"station_id": sold["id"]}, 409), ({"slot_start": "unavailable"}, 409),
            ({"station_id": "unknown"}, 404),
        ]:
            self.call("POST", "/bookings", {**data, **patch}, expected)
            self.assertEqual(self.call("GET", "/me"), original)
        data = {"station_id": other["id"], "slot_start": other["slots"][1]}
        updated = self.call("POST", "/bookings", data)
        self.assertNotEqual(original["booking"]["id"], updated["booking"]["id"])
        for field, value in zip(updated["progress"]["fields"],
                                ["小棠", "1998-03", "镜湖街道", "全职", "没有", "下周", "半年"]):
            changed = self.call("PATCH", "/me", {"field": field, "value": value})
            self.assertEqual(changed["booking"], updated["booking"])
        self.assertEqual(changed["candidate"]["status"], "booked")
        self.assertFalse(changed["candidate"]["has_ebike"])
        self.assertEqual(changed["candidate"]["job_type"], "fulltime")
        copy = self.call("GET", "/me/export")
        self.assertEqual(copy["values"][0], "小棠")
        self.assertNotIn("syn_", str(copy))
        self.assertEqual(copy["events"].count("booking.created"), 2)
        self.assertEqual(copy["events"].count("booking.cancelled"), 1)
        cancelled = self.call("DELETE", "/bookings")
        self.assertEqual(cancelled["booking"]["status"], "cancelled")
        self.assertEqual(self.call("DELETE", "/bookings"), cancelled)
        self.assertEqual(self.call("DELETE", "/me")["code"], "DELETED")
        self.assertFalse(self.key in main.SESSIONS)
        self.call("GET", "/me", status=401)
        self.call("GET", "/me/export", status=401)

    def test_05_stop_and_expiry(self):
        self.start()
        self.say("我不是未成年", 422)
        self.say("未成年人可以咨询吗？", 422)
        self.assertEqual(self.call("GET", "/me")["progress"]["done"], 0)
        for message in ("我未成年", "我今年17岁", "未满十八", "我还没满 18 周岁", "我十六岁"):
            self.start()
            self.say("阿屿")
            state = self.say(message)
            self.assertEqual(state["actions"], ["end_minor"])
            self.assertIsNone(state["candidate"])
            self.assertFalse(state["history"] or state["values"] or state["quick_replies"])
            self.call("GET", "/me", status=401)
        self.start()
        main.SESSIONS[self.key].candidate.retention_until = main.now() - timedelta(seconds=1)
        self.call("GET", "/me", status=401)
        self.assertFalse(self.key in main.SESSIONS)

    def test_06_local_vault_no_user_reveal(self):
        self.start()
        self.call("POST", "/vault/tokenize", {"type": "phone", "value": "NON_FIXTURE"}, 422)
        token = self.call("POST", "/vault/tokenize", {"type": "phone", "value": "虚拟号-01"})["token"]
        payload = {"token": token, "reason": "synthetic-audit"}
        self.call("POST", "/vault/detokenize", payload, 403)
        privileged = {"X-Mock-Privilege": main._PRIVILEGE}
        revealed = self.call("POST", "/vault/detokenize", payload, headers=privileged)
        self.assertEqual(revealed["value"], "虚拟号-01")
        self.assertEqual([x[1] for x in main.SESSIONS[self.key].audit], ["denied", "synthetic-audit"])
        self.start()
        self.call("POST", "/vault/detokenize", payload, 404, privileged)

    def test_07_signed_loopback_and_deduplication(self):
        self.fill()
        self.say("转人工")
        session = main.SESSIONS[self.key]
        self.assertEqual(list(session.received.values()),
                         ["candidate.created"] + ["candidate.updated"] * 7 +
                         ["candidate.completed", "handoff.requested"])
        raw = session.outbox[-1]
        signature = hmac.new(main._SIGN, raw, hashlib.sha256).hexdigest()
        self.assertFalse(session.receive(raw, signature))
        self.assertFalse(session.receive(raw + b" ", signature))
        self.assertFalse(session.receive(raw, ""))
        self.assertEqual(len(session.received), len(session.outbox))
        for event in session.outbox:
            self.assertEqual(set(json.loads(event)), {"id", "type", "candidate_id", "at"})

    def test_08_schema_and_health(self):
        self.assertEqual(self.call("GET", "/health"), {"status": "ok"})
        doc = self.call("GET", "/openapi.json")
        self.assertEqual(len(doc["paths"]), 8)
        self.assertEqual(doc["components"]["securitySchemes"]["APIKeyHeader"]["name"], "X-Session-Token")
        self.assertIn("security", doc["paths"]["/api/v1/me"]["get"])
        self.assertNotIn("security", doc["paths"]["/api/v1/agent/sessions"]["post"])
        self.call("GET", "/unavailable", status=404)


    def test_09_static_compression_scope(self):
        with TemporaryDirectory(prefix="api-static-") as directory, patch.object(main, "DIST", Path(directory)):
            for route, media in [("bundle.js", "text/javascript"), ("app.css", "text/css"),
                                 ("index.html", "text/html")]:
                fixture = (route + " /* local synthetic */\n").encode() * 200
                (Path(directory) / route).write_bytes(fixture)
                for accept in ["br, gzip, deflate", "gzip;q=0, *", "identity", "gzip;q=0.5"]:
                    gzip_ok = accept in ("br, gzip, deflate", "gzip;q=0.5") and route != "index.html"
                    conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
                    try:
                        conn.request("GET", "/" if route == "index.html" else "/" + route,
                                     headers={"Accept-Encoding": accept})
                        response = conn.getresponse()
                        self.assertEqual(response.status, 200)
                        self.assertIn("no-store", response.getheader("Cache-Control", ""))
                        self.assertIn(media, response.getheader("Content-Type", ""))
                        self.assertEqual(response.getheader("Content-Encoding"), "gzip" if gzip_ok else None)
                        if route != "index.html":
                            self.assertEqual(response.getheader("Vary"), "Accept-Encoding")
                        body = response.read()
                        self.assertEqual(len(body), int(response.getheader("Content-Length")))
                        self.assertEqual(gzip.decompress(body) if gzip_ok else body, fixture)
                    finally:
                        conn.close()
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            conn.request("GET", "/api/v1/openapi.json", headers={"Accept-Encoding": "gzip"})
            response = conn.getresponse()
            self.assertIsNone(response.getheader("Content-Encoding"))
            self.assertIn("paths", json.loads(response.read()))
        finally:
            conn.close()


if __name__ == "__main__":
    unittest.main()
