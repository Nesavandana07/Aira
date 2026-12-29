"""Smoke test for Aira's FastAPI backend: OTP auth, NL task creation, and missed rollover."""

from __future__ import annotations

import os
import tempfile
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient


def run_tests() -> None:
    tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
    tmp_db.close()
    os.environ["AIRA_DB_PATH"] = tmp_db.name
    os.environ["AIRA_OTP_DEV_ECHO"] = "true"

    from main import app  # noqa: E402
    from database import init_db  # noqa: E402

    init_db()
    with TestClient(app) as client:
        assert client.get("/health").status_code == 200

        # 1. Email-only OTP flow
        r1 = client.post("/auth/request-otp", json={"email": "aira.tester@example.com"})
        assert r1.status_code == 200, r1.text
        dev_code = r1.json()["devCode"]
        assert len(dev_code) == 6

        r2 = client.post(
            "/auth/verify-otp",
            json={"email": "aira.tester@example.com", "code": dev_code, "deviceLabel": "SmokeTest"},
        )
        assert r2.status_code == 200, r2.text
        token = r2.json()["accessToken"]
        headers = {"Authorization": f"Bearer {token}"}

        # 2. Auto-login / session validation
        assert client.get("/auth/me", headers=headers).status_code == 200

        # 3. Natural language task creation
        r3 = client.post(
            "/tasks/natural",
            headers=headers,
            json={"text": "Remind me to review sprint notes at 5 pm urgent"},
        )
        assert r3.status_code == 200, r3.text
        created = r3.json()["task"]
        assert created["priority"] == "high"
        assert created["dueAt"] is not None

        # 4. Missed task rollover
        past_due = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
        r4 = client.post(
            "/tasks",
            headers=headers,
            json={"title": "Past-due check", "dueAt": past_due, "priority": "normal"},
        )
        assert r4.status_code == 200, r4.text
        r5 = client.post("/scheduler/rollover", headers=headers)
        assert r5.status_code == 200 and r5.json()["rolledOver"] >= 1

        missed = client.get("/tasks?status=missed", headers=headers).json()["tasks"]
        assert any(t["title"] == "Past-due check" for t in missed)

        # 5. Complete & Snooze
        assert client.post(f"/tasks/{created['id']}/complete", headers=headers).json()["task"]["status"] == "completed"
        assert client.post(f"/tasks/{r4.json()['task']['id']}/snooze", headers=headers, json={"minutes": 30}).json()["task"]["status"] == "pending"

    os.unlink(tmp_db.name)
    print("ALL BACKEND SMOKE TESTS PASSED")


if __name__ == "__main__":
    run_tests()
