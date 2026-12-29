"""Environment configuration for the Aira FastAPI backend."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import List

try:
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:
    pass


def _split_csv(value: str, default: List[str]) -> List[str]:
    if not value.strip():
        return default
    return [item.strip() for item in value.split(",") if item.strip()]


def _bool_env(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    db_path: str = os.getenv("AIRA_DB_PATH", "./aira.db")
    cors_origins: List[str] = field(
        default_factory=lambda: _split_csv(
            os.getenv("AIRA_CORS_ORIGINS", ""),
            [
                "http://localhost:5173",
                "http://127.0.0.1:5173",
                "tauri://localhost",
                "http://tauri.localhost",
            ],
        )
    )
    auth_provider: str = os.getenv("AIRA_AUTH_PROVIDER", "local").lower()
    debug_otp: bool = _bool_env("DEBUG_OTP", _bool_env("AIRA_OTP_DEV_ECHO", True))
    otp_ttl_minutes: int = int(os.getenv("AIRA_OTP_TTL_MINUTES", "10"))
    session_ttl_days: int = int(os.getenv("AIRA_SESSION_TTL_DAYS", "30"))
    scheduler_interval_seconds: int = int(os.getenv("AIRA_SCHEDULER_INTERVAL", "20"))

    # LLM providers for open-ended chat & NL task parsing
    # Priority: Gemini -> OpenAI -> Ollama -> Deterministic fallback
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "")
    gemini_model: str = os.getenv("GEMINI_MODEL", "gemini-2.0-flash")
    openai_api_key: str = os.getenv("OPENAI_API_KEY", "")
    openai_model: str = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
    ollama_base_url: str = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
    ollama_model: str = os.getenv("OLLAMA_MODEL", "llama3.2")

    # SMTP email OTP delivery
    smtp_host: str = os.getenv("SMTP_HOST", "")
    smtp_port: int = int(os.getenv("SMTP_PORT", "587"))
    smtp_user: str = os.getenv("SMTP_USER", "")
    smtp_password: str = os.getenv("SMTP_PASSWORD", os.getenv("SMTP_PASS", ""))
    smtp_tls: bool = _bool_env("SMTP_TLS", True)
    mail_from: str = os.getenv("MAIL_FROM", os.getenv("SMTP_FROM", "no-reply@aira.local"))

    # Optional transactional email providers
    resend_api_key: str = os.getenv("RESEND_API_KEY", "")
    sendgrid_api_key: str = os.getenv("SENDGRID_API_KEY", "")

    # Optional external auth providers
    supabase_url: str = os.getenv("SUPABASE_URL", "")
    supabase_anon_key: str = os.getenv("SUPABASE_ANON_KEY", "")
    firebase_web_api_key: str = os.getenv("FIREBASE_WEB_API_KEY", "")

    @property
    def smtp_configured(self) -> bool:
        return bool(self.smtp_host and self.smtp_user and self.smtp_password)

    @property
    def email_delivery_mode(self) -> str:
        if self.resend_api_key:
            return "resend"
        if self.sendgrid_api_key:
            return "sendgrid"
        if self.smtp_configured:
            return "smtp"
        return "unconfigured"


settings = Settings()
