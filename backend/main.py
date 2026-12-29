"""FastAPI backend for Aira — AI Fairy Personal Companion."""

from __future__ import annotations

import asyncio
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Literal, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from auth import (
    create_otp_challenge,
    get_current_user,
    revoke_session,
    verify_magic_token,
    verify_otp_challenge,
)
from config import settings
from chat import generate_chat_reply
from database import db_session, init_db
from nlp import parse_natural_language_task
from scheduler import rollover_missed_tasks, scheduler_loop


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    rollover_missed_tasks()
    stop_event = asyncio.Event()
    task = asyncio.create_task(scheduler_loop(stop_event))
    try:
        yield
    finally:
        stop_event.set()
        await task


app = FastAPI(
    title="Aira Companion API",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------
class OtpRequestPayload(BaseModel):
    email: str


class OtpVerifyPayload(BaseModel):
    email: str
    code: str = Field(min_length=6, max_length=6)
    deviceLabel: str = "Aira Client"


class MagicVerifyPayload(BaseModel):
    token: str
    deviceLabel: str = "Aira Client"


class TaskCreatePayload(BaseModel):
    title: str = Field(min_length=1, max_length=240)
    notes: str = ""
    dueAt: Optional[str] = None
    priority: Literal["low", "normal", "high"] = "normal"
    source: Literal["form", "nl", "sync"] = "form"


class TaskNaturalPayload(BaseModel):
    text: str = Field(min_length=1, max_length=500)


class TaskUpdatePayload(BaseModel):
    title: Optional[str] = None
    notes: Optional[str] = None
    dueAt: Optional[str] = None
    status: Optional[Literal["pending", "completed", "missed"]] = None
    priority: Optional[Literal["low", "normal", "high"]] = None


class SnoozePayload(BaseModel):
    minutes: int = Field(default=15, ge=1, le=10080)


class ChatHistoryItem(BaseModel):
    role: str
    text: str


class ChatPayload(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    history: List[ChatHistoryItem] = Field(default_factory=list)


def _row_to_task(row: Any) -> Dict[str, Any]:
    return {
        "id": row["id"],
        "userId": row["user_id"],
        "title": row["title"],
        "notes": row["notes"],
        "dueAt": row["due_at"],
        "status": row["status"],
        "priority": row["priority"],
        "reminderSent": bool(row["reminder_sent"]),
        "source": row["source"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
        "completedAt": row["completed_at"],
    }


# ---------------------------------------------------------------------------
# Health & Auth
# ---------------------------------------------------------------------------
@app.get("/health")
def health() -> Dict[str, Any]:
    return {
        "ok": True,
        "service": "aira-backend",
        "authProvider": settings.auth_provider,
        "emailDelivery": settings.email_delivery_mode,
        "smtpConfigured": settings.smtp_configured,
        "debugOtp": settings.debug_otp,
        "llmConfigured": bool(settings.gemini_api_key or settings.openai_api_key),
        "llmProvider": (
            "gemini"
            if settings.gemini_api_key
            else "openai"
            if settings.openai_api_key
            else "ollama/fallback"
        ),
        "time": datetime.now(timezone.utc).isoformat(),
    }


@app.post("/auth/request-otp")
def auth_request_otp(payload: OtpRequestPayload) -> Dict[str, Optional[str]]:
    return create_otp_challenge(payload.email)


@app.post("/auth/verify-otp")
def auth_verify_otp(payload: OtpVerifyPayload) -> Dict[str, object]:
    return verify_otp_challenge(payload.email, payload.code, device_label=payload.deviceLabel)


@app.post("/auth/verify-magic")
def auth_verify_magic(payload: MagicVerifyPayload) -> Dict[str, object]:
    return verify_magic_token(payload.token, device_label=payload.deviceLabel)


@app.get("/auth/me")
def auth_me(user: Dict[str, str] = Depends(get_current_user)) -> Dict[str, str]:
    return user


@app.post("/auth/logout")
def auth_logout(authorization: Optional[str] = Header(default=None)) -> Dict[str, bool]:
    if authorization and authorization.lower().startswith("bearer "):
        revoke_session(authorization.split(" ", 1)[1].strip())
    return {"ok": True}


# ---------------------------------------------------------------------------
# Tasks & Scheduler
# ---------------------------------------------------------------------------
@app.get("/tasks")
def list_tasks(
    status_filter: Optional[Literal["pending", "completed", "missed"]] = Query(default=None, alias="status"),
    user: Dict[str, str] = Depends(get_current_user),
) -> Dict[str, Any]:
    rollover_missed_tasks()
    with db_session() as conn:
        if status_filter:
            rows = conn.execute(
                "SELECT * FROM tasks WHERE user_id = ? AND status = ? ORDER BY COALESCE(due_at, created_at) ASC",
                (user["id"], status_filter),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM tasks WHERE user_id = ? ORDER BY COALESCE(due_at, created_at) ASC",
                (user["id"],),
            ).fetchall()
    return {"tasks": [_row_to_task(r) for r in rows]}


@app.get("/tasks/summary")
def task_summary(user: Dict[str, str] = Depends(get_current_user)) -> Dict[str, int]:
    rollover_missed_tasks()
    with db_session() as conn:
        rows = conn.execute(
            "SELECT status, COUNT(*) AS cnt FROM tasks WHERE user_id = ? GROUP BY status",
            (user["id"],),
        ).fetchall()
    counts = {"pending": 0, "completed": 0, "missed": 0}
    for r in rows:
        counts[r["status"]] = int(r["cnt"])
    return counts


@app.post("/tasks")
def create_task(
    payload: TaskCreatePayload,
    user: Dict[str, str] = Depends(get_current_user),
) -> Dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    task_id = str(uuid.uuid4())
    with db_session() as conn:
        conn.execute(
            """
            INSERT INTO tasks (id, user_id, title, notes, due_at, status, priority, reminder_sent, source, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 'pending', ?, 0, ?, ?, ?)
            """,
            (task_id, user["id"], payload.title.strip(), payload.notes, payload.dueAt, payload.priority, payload.source, now, now),
        )
        row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    return {"task": _row_to_task(row)}


@app.post("/tasks/natural")
async def create_task_from_nl(
    payload: TaskNaturalPayload,
    user: Dict[str, str] = Depends(get_current_user),
) -> Dict[str, Any]:
    parsed = await parse_natural_language_task(payload.text)
    now = datetime.now(timezone.utc).isoformat()
    task_id = str(uuid.uuid4())
    with db_session() as conn:
        conn.execute(
            """
            INSERT INTO tasks (id, user_id, title, notes, due_at, status, priority, reminder_sent, source, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 'pending', ?, 0, 'nl', ?, ?)
            """,
            (
                task_id,
                user["id"],
                parsed["title"],
                parsed["notes"] or "",
                parsed["dueAt"],
                parsed["priority"],
                now,
                now,
            ),
        )
        row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    return {"task": _row_to_task(row), "parser": parsed.get("parser", "deterministic")}


@app.patch("/tasks/{task_id}")
def update_task(
    task_id: str,
    payload: TaskUpdatePayload,
    user: Dict[str, str] = Depends(get_current_user),
) -> Dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    with db_session() as conn:
        existing = conn.execute(
            "SELECT * FROM tasks WHERE id = ? AND user_id = ?",
            (task_id, user["id"]),
        ).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Task not found.")

        title = payload.title.strip() if payload.title is not None else existing["title"]
        notes = payload.notes if payload.notes is not None else existing["notes"]
        due_at = payload.dueAt if payload.dueAt is not None else existing["due_at"]
        status_val = payload.status if payload.status is not None else existing["status"]
        priority = payload.priority if payload.priority is not None else existing["priority"]
        completed_at = existing["completed_at"]
        if status_val == "completed" and not completed_at:
            completed_at = now
        elif status_val != "completed":
            completed_at = None

        conn.execute(
            """
            UPDATE tasks
            SET title = ?, notes = ?, due_at = ?, status = ?, priority = ?, completed_at = ?, updated_at = ?
            WHERE id = ? AND user_id = ?
            """,
            (title, notes, due_at, status_val, priority, completed_at, now, task_id, user["id"]),
        )
        row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    return {"task": _row_to_task(row)}


@app.post("/tasks/{task_id}/complete")
def complete_task(task_id: str, user: Dict[str, str] = Depends(get_current_user)) -> Dict[str, Any]:
    return update_task(task_id, TaskUpdatePayload(status="completed"), user=user)


@app.post("/tasks/{task_id}/snooze")
def snooze_task(
    task_id: str,
    payload: SnoozePayload,
    user: Dict[str, str] = Depends(get_current_user),
) -> Dict[str, Any]:
    new_due = (datetime.now(timezone.utc) + timedelta(minutes=payload.minutes)).isoformat()
    with db_session() as conn:
        existing = conn.execute(
            "SELECT id FROM tasks WHERE id = ? AND user_id = ?",
            (task_id, user["id"]),
        ).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Task not found.")
        conn.execute(
            """
            UPDATE tasks
            SET due_at = ?, status = 'pending', reminder_sent = 0, updated_at = ?
            WHERE id = ? AND user_id = ?
            """,
            (new_due, datetime.now(timezone.utc).isoformat(), task_id, user["id"]),
        )
        row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    return {"task": _row_to_task(row)}


@app.delete("/tasks/{task_id}")
def delete_task(task_id: str, user: Dict[str, str] = Depends(get_current_user)) -> Dict[str, bool]:
    with db_session() as conn:
        cur = conn.execute("DELETE FROM tasks WHERE id = ? AND user_id = ?", (task_id, user["id"]))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Task not found.")
    return {"ok": True}


@app.post("/scheduler/rollover")
def trigger_rollover(user: Dict[str, str] = Depends(get_current_user)) -> Dict[str, Any]:
    _ = user
    updated = rollover_missed_tasks()
    return {"rolledOver": updated, "time": datetime.now(timezone.utc).isoformat()}


@app.get("/reminders/due")
def due_reminders(user: Dict[str, str] = Depends(get_current_user)) -> Dict[str, List[Dict[str, Any]]]:
    now = datetime.now(timezone.utc).isoformat()
    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT * FROM tasks
            WHERE user_id = ? AND status = 'pending' AND reminder_sent = 0 AND due_at IS NOT NULL AND due_at <= ?
            ORDER BY due_at ASC
            """,
            (user["id"], now),
        ).fetchall()
    return {"reminders": [_row_to_task(r) for r in rows]}


@app.post("/api/chat")
async def api_chat(
    payload: ChatPayload,
    user: Dict[str, str] = Depends(get_current_user),
) -> Dict[str, Any]:
    history = [{"role": h.role, "text": h.text} for h in payload.history]
    result = await generate_chat_reply(payload.message, history)
    created_task: Optional[Dict[str, Any]] = None

    draft = result.get("taskDraft")
    if isinstance(draft, dict) and draft.get("title"):
        now = datetime.now(timezone.utc).isoformat()
        task_id = str(uuid.uuid4())
        with db_session() as conn:
            conn.execute(
                """
                INSERT INTO tasks (id, user_id, title, notes, due_at, status, priority, reminder_sent, source, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, 'pending', ?, 0, 'nl', ?, ?)
                """,
                (
                    task_id,
                    user["id"],
                    draft["title"],
                    draft.get("notes") or "",
                    draft.get("dueAt"),
                    draft.get("priority") or "normal",
                    now,
                    now,
                ),
            )
            row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
            created_task = _row_to_task(row)

    return {
        "reply": result["reply"],
        "emotion": result["emotion"],
        "gesture": result["gesture"],
        "provider": result["provider"],
        "created_task": created_task,
        "task": created_task,
    }
