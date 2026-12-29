"""Natural-language task parsing: Gemini -> OpenAI -> Ollama -> deterministic fallback."""

from __future__ import annotations

import asyncio
import json
import re
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Dict, Optional

from config import settings


def _http_post_json(url: str, payload: dict, headers: Optional[dict] = None, timeout: float = 8.0) -> dict:
    body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": "application/json", **(headers or {})},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _deterministic_parse(text: str, now: Optional[datetime] = None) -> Dict[str, Optional[str]]:
    base = now or datetime.now(timezone.utc)
    raw = text.strip()
    lower = raw.lower()

    priority = "normal"
    if any(w in lower for w in ("urgent", "asap", "high priority", "important", "critical")):
        priority = "high"
    elif any(w in lower for w in ("low priority", "whenever", "someday", "maybe")):
        priority = "low"

    target_date = base.date()
    date_matched = False

    if "tomorrow" in lower:
        target_date = (base + timedelta(days=1)).date()
        date_matched = True
    elif "today" in lower or "tonight" in lower:
        target_date = base.date()
        date_matched = True
    else:
        weekdays = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
        for idx, name in enumerate(weekdays):
            if name in lower:
                days_ahead = (idx - base.weekday()) % 7
                if days_ahead == 0:
                    days_ahead = 7
                target_date = (base + timedelta(days=days_ahead)).date()
                date_matched = True
                break

    due_at: Optional[str] = None
    rel_match = re.search(r"\bin\s+(\d+)\s*(min|mins|minute|minutes|hr|hrs|hour|hours)\b", lower)
    if rel_match:
        amount = int(rel_match.group(1))
        unit = rel_match.group(2)
        delta = timedelta(minutes=amount) if unit.startswith("min") else timedelta(hours=amount)
        due_at = (base + delta).replace(second=0, microsecond=0).isoformat()
    else:
        time_match = re.search(r"\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b", lower)
        if time_match:
            hour = int(time_match.group(1))
            minute = int(time_match.group(2) or "0")
            meridiem = time_match.group(3)
            if meridiem == "pm" and hour != 12:
                hour += 12
            if meridiem == "am" and hour == 12:
                hour = 0
            candidate = datetime(
                target_date.year, target_date.month, target_date.day, hour, minute, tzinfo=timezone.utc
            )
            if not date_matched and candidate <= base:
                candidate += timedelta(days=1)
            due_at = candidate.isoformat()
        elif "tonight" in lower:
            due_at = datetime(
                target_date.year, target_date.month, target_date.day, 20, 0, tzinfo=timezone.utc
            ).isoformat()
        elif date_matched:
            due_at = datetime(
                target_date.year, target_date.month, target_date.day, 9, 0, tzinfo=timezone.utc
            ).isoformat()

    title = re.sub(
        r"^(?:hey\s+aira[,!]?\s*)?(?:remind\s+me\s+to|please\s+|add\s+(?:a\s+)?task\s+(?:to\s+)?|set\s+(?:a\s+)?reminder\s+(?:to\s+|for\s+)?)",
        "",
        raw,
        flags=re.IGNORECASE,
    )
    title = re.sub(
        r"\b(?:today|tomorrow|tonight|on\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|in\s+\d+\s*(?:min|mins|minute|minutes|hr|hrs|hour|hours)|at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b",
        "",
        title,
        flags=re.IGNORECASE,
    )
    title = re.sub(r"\s{2,}", " ", title).strip(" ,.-") or raw

    return {
        "title": title[0].upper() + title[1:] if len(title) > 1 else title.upper(),
        "dueAt": due_at,
        "priority": priority,
        "notes": f'Created from: "{raw}"',
        "parser": "deterministic",
    }


def _strip_json_fences(raw_text: str) -> dict:
    cleaned = raw_text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    return json.loads(cleaned)


async def _try_gemini(text: str) -> Optional[Dict[str, Optional[str]]]:
    if not settings.gemini_api_key:
        return None
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent?key={settings.gemini_api_key}"
    )
    prompt = (
        "Return ONLY valid JSON with keys title (string), dueAt (ISO-8601 UTC string or null), "
        "priority ('low'|'normal'|'high'), notes (string). Current UTC time: "
        f"{datetime.now(timezone.utc).isoformat()}. User task: {text}"
    )
    try:
        data = await asyncio.to_thread(
            _http_post_json,
            url,
            {"contents": [{"parts": [{"text": prompt}]}]},
            None,
            6.0,
        )
        raw_text = data["candidates"][0]["content"]["parts"][0]["text"]
        payload = _strip_json_fences(raw_text)
        if isinstance(payload, dict) and payload.get("title"):
            return {
                "title": str(payload["title"]),
                "dueAt": payload.get("dueAt") or None,
                "priority": payload.get("priority") if payload.get("priority") in {"low", "normal", "high"} else "normal",
                "notes": str(payload.get("notes") or f'Created from: "{text}"'),
                "parser": "gemini",
            }
    except Exception:
        return None
    return None


async def _try_openai(text: str) -> Optional[Dict[str, Optional[str]]]:
    if not settings.openai_api_key:
        return None
    prompt = (
        "Return ONLY valid JSON with keys title (string), dueAt (ISO-8601 UTC string or null), "
        "priority ('low'|'normal'|'high'), notes (string). Current UTC time: "
        f"{datetime.now(timezone.utc).isoformat()}. User task: {text}"
    )
    try:
        data = await asyncio.to_thread(
            _http_post_json,
            "https://api.openai.com/v1/chat/completions",
            {
                "model": settings.openai_model,
                "response_format": {"type": "json_object"},
                "messages": [{"role": "user", "content": prompt}],
            },
            {"Authorization": f"Bearer {settings.openai_api_key}"},
            6.0,
        )
        payload = _strip_json_fences(data["choices"][0]["message"]["content"])
        if isinstance(payload, dict) and payload.get("title"):
            return {
                "title": str(payload["title"]),
                "dueAt": payload.get("dueAt") or None,
                "priority": payload.get("priority") if payload.get("priority") in {"low", "normal", "high"} else "normal",
                "notes": str(payload.get("notes") or f'Created from: "{text}"'),
                "parser": "openai",
            }
    except Exception:
        return None
    return None


async def _try_ollama(text: str) -> Optional[Dict[str, Optional[str]]]:
    if not settings.ollama_base_url:
        return None
    prompt = (
        "Extract a task as strict JSON with keys title (string), dueAt (ISO-8601 UTC string or null), "
        "priority ('low'|'normal'|'high'), notes (string). Current UTC time: "
        f"{datetime.now(timezone.utc).isoformat()}. Input: {text}"
    )
    try:
        data = await asyncio.to_thread(
            _http_post_json,
            f"{settings.ollama_base_url.rstrip('/')}/api/generate",
            {"model": settings.ollama_model, "prompt": prompt, "stream": False, "format": "json"},
            None,
            2.5,
        )
        payload = _strip_json_fences(data.get("response", "{}"))
        if isinstance(payload, dict) and payload.get("title"):
            return {
                "title": str(payload["title"]),
                "dueAt": payload.get("dueAt") or None,
                "priority": payload.get("priority") if payload.get("priority") in {"low", "normal", "high"} else "normal",
                "notes": str(payload.get("notes") or f'Created from: "{text}"'),
                "parser": "ollama",
            }
    except Exception:
        return None
    return None


async def parse_natural_language_task(text: str) -> Dict[str, Optional[str]]:
    for fn in (_try_gemini, _try_openai, _try_ollama):
        res = await fn(text)
        if res:
            return res
    return _deterministic_parse(text)
