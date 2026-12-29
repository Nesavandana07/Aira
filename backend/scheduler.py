"""Background scheduler that rolls past-due uncompleted tasks into `missed`."""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Optional

from config import settings
from database import db_session


def rollover_missed_tasks(grace_minutes: int = 0) -> int:
    """Mark any pending task whose `due_at` has passed as `missed`."""
    cutoff = (datetime.now(timezone.utc) - timedelta(minutes=grace_minutes)).isoformat()
    now_iso = datetime.now(timezone.utc).isoformat()
    with db_session() as conn:
        cur = conn.execute(
            """
            UPDATE tasks
            SET status = 'missed', updated_at = ?
            WHERE status = 'pending'
              AND due_at IS NOT NULL
              AND due_at < ?
            """,
            (now_iso, cutoff),
        )
        return cur.rowcount


async def scheduler_loop(stop_event: asyncio.Event) -> None:
    while not stop_event.is_set():
        try:
            rollover_missed_tasks(grace_minutes=0)
        except Exception:
            pass
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=settings.scheduler_interval_seconds)
        except asyncio.TimeoutError:
            continue
