"""Open-ended AI assistant chat engine: Gemini -> OpenAI -> Ollama -> fallback."""

from __future__ import annotations

import asyncio
import json
import re
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

from config import settings
from nlp import parse_natural_language_task

VALID_EMOTIONS = {"happy", "thinking", "encouraging", "alert", "calm"}
VALID_GESTURES = {"idle_float", "wave", "point", "nod", "listen_tilt", "celebrate"}

SYSTEM_PROMPT = (
    "You are Aira, a warm, clever, expressive AI fairy personal companion. "
    "Answer general questions clearly and helpfully — never repeat or parrot what the user said. "
    "Respond ONLY with valid JSON containing keys: "
    '"reply" (string, concise conversational answer), '
    '"emotion" ("happy"|"thinking"|"encouraging"|"alert"|"calm"), '
    '"gesture" ("idle_float"|"wave"|"point"|"nod"|"listen_tilt"|"celebrate").'
)


def _http_post_json(url: str, payload: dict, headers: Optional[dict] = None, timeout: float = 10.0) -> dict:
    body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": "application/json", **(headers or {})},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _looks_like_task_intent(text: str) -> bool:
    return bool(
        re.search(
            r"\b(remind me|add (a )?task|schedule|set (a )?reminder|don'?t forget to|todo:?)\b",
            text,
            flags=re.IGNORECASE,
        )
    )


def _infer_emotion_gesture(message: str, reply: str, has_task: bool) -> Tuple[str, str]:
    lower = f"{message} {reply}".lower()
    if has_task:
        return "encouraging", "point"
    if any(w in lower for w in ("hello", "hi!", "hey", "welcome", "good morning", "good evening")):
        return "happy", "wave"
    if any(w in lower for w in ("completed", "congrats", "awesome", "great job", "nailed it", "done")):
        return "happy", "celebrate"
    if any(w in lower for w in ("urgent", "missed", "warning", "deadline", "hurry")):
        return "alert", "point"
    if any(w in lower for w in ("you got this", "keep going", "proud", "step by step", "try")):
        return "encouraging", "nod"
    if any(w in lower for w in ("calm", "relax", "breathe", "sleep", "evening")):
        return "calm", "idle_float"
    return "happy", "nod"


def _parse_structured_llm_output(raw_text: str, message: str, has_task: bool) -> Tuple[str, str, str]:
    cleaned = raw_text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    try:
        data = json.loads(cleaned)
        if isinstance(data, dict) and data.get("reply"):
            reply = str(data["reply"]).strip()
            emotion = str(data.get("emotion", "")).lower()
            gesture = str(data.get("gesture", "")).lower()
            if emotion not in VALID_EMOTIONS or gesture not in VALID_GESTURES:
                d_em, d_ge = _infer_emotion_gesture(message, reply, has_task)
                emotion = emotion if emotion in VALID_EMOTIONS else d_em
                gesture = gesture if gesture in VALID_GESTURES else d_ge
            return reply, emotion, gesture
    except Exception:
        pass
    d_em, d_ge = _infer_emotion_gesture(message, cleaned, has_task)
    return cleaned or raw_text.strip(), d_em, d_ge


def _deterministic_fallback(message: str, task_title: Optional[str]) -> Tuple[str, str, str]:
    lower = message.lower().strip()
    if task_title:
        return (
            f"Got it — I scheduled \"{task_title}\" in your Pending tasks. Want me to break it into quick steps?",
            "encouraging",
            "point",
        )
    if lower in {"hi", "hello", "hey"} or lower.startswith(("hi ", "hello ", "hey ")):
        return (
            "Hey! I'm Aira, right here with you. What are we working on, studying, or brainstorming today?",
            "happy",
            "wave",
        )
    if "recursion" in lower:
        return (
            "Recursion is like opening nested Russian dolls: a function solves a smaller version of itself until it hits the tiniest doll (the base case), then returns back up.",
            "encouraging",
            "nod",
        )
    if "routine" in lower or "evening" in lower or "calm" in lower:
        return (
            "Try a 3-step wind-down: dim screens 30 minutes early, jot down tomorrow's top priority, and stretch for 5 minutes with a warm drink.",
            "calm",
            "idle_float",
        )
    if "study" in lower or "plan" in lower:
        return (
            "Let's use a 50/10 focus rhythm: 50 minutes on one concrete topic, a 10-minute screen-free break, then a 5-minute active recall quiz.",
            "encouraging",
            "nod",
        )
    return (
        "Good question! I'm currently in offline fallback mode because no live LLM responded. Add a valid GEMINI_API_KEY, OPENAI_API_KEY, or Ollama instance in backend/.env for full AI answers — or say \"Remind me to...\" anytime to schedule tasks.",
        "calm",
        "nod",
    )


async def _try_gemini_chat(message: str, history: List[Dict[str, str]]) -> Optional[str]:
    if not settings.gemini_api_key:
        return None
    contents = []
    for item in history[-10:]:
        role = "model" if item.get("role") == "aira" else "user"
        contents.append({"role": role, "parts": [{"text": item.get("text", "")}]})
    contents.append({"role": "user", "parts": [{"text": message}]})

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent?key={settings.gemini_api_key}"
    )
    try:
        data = await asyncio.to_thread(
            _http_post_json,
            url,
            {
                "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
                "contents": contents,
                "generationConfig": {"responseMimeType": "application/json"},
            },
            None,
            10.0,
        )
        return data["candidates"][0]["content"]["parts"][0]["text"].strip() or None
    except Exception:
        return None


async def _try_openai_chat(message: str, history: List[Dict[str, str]]) -> Optional[str]:
    if not settings.openai_api_key:
        return None
    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    for item in history[-10:]:
        role = "assistant" if item.get("role") == "aira" else "user"
        messages.append({"role": role, "content": item.get("text", "")})
    messages.append({"role": "user", "content": message})

    try:
        data = await asyncio.to_thread(
            _http_post_json,
            "https://api.openai.com/v1/chat/completions",
            {
                "model": settings.openai_model,
                "response_format": {"type": "json_object"},
                "messages": messages,
            },
            {"Authorization": f"Bearer {settings.openai_api_key}"},
            10.0,
        )
        return data["choices"][0]["message"]["content"].strip() or None
    except Exception:
        return None


async def _try_ollama_chat(message: str, history: List[Dict[str, str]]) -> Optional[str]:
    if not settings.ollama_base_url:
        return None
    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    for item in history[-10:]:
        role = "assistant" if item.get("role") == "aira" else "user"
        messages.append({"role": role, "content": item.get("text", "")})
    messages.append({"role": "user", "content": message})

    try:
        data = await asyncio.to_thread(
            _http_post_json,
            f"{settings.ollama_base_url.rstrip('/')}/api/chat",
            {"model": settings.ollama_model, "messages": messages, "stream": False, "format": "json"},
            None,
            6.0,
        )
        return data.get("message", {}).get("content", "").strip() or None
    except Exception:
        return None


async def generate_chat_reply(
    message: str,
    history: List[Dict[str, str]],
) -> Dict[str, Any]:
    task_draft: Optional[Dict[str, Optional[str]]] = None
    if _looks_like_task_intent(message):
        task_draft = await parse_natural_language_task(message)

    for provider_name, fn in (
        ("gemini", _try_gemini_chat),
        ("openai", _try_openai_chat),
        ("ollama", _try_ollama_chat),
    ):
        raw = await fn(message, history)
        if raw:
            reply, emotion, gesture = _parse_structured_llm_output(raw, message, bool(task_draft))
            return {
                "reply": reply,
                "emotion": emotion,
                "gesture": gesture,
                "provider": provider_name,
                "taskDraft": task_draft,
            }

    reply, emotion, gesture = _deterministic_fallback(
        message, task_draft["title"] if task_draft else None
    )
    return {
        "reply": reply,
        "emotion": emotion,
        "gesture": gesture,
        "provider": "fallback",
        "taskDraft": task_draft,
    }
