"""Email-only OTP & Magic Link auth with real SMTP + Resend/SendGrid provider hooks."""

from __future__ import annotations

import hashlib
import logging
import secrets
import smtplib
import ssl
import uuid
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Dict, Optional, Tuple

from fastapi import Depends, Header, HTTPException, status

from config import settings
from database import db_session

logger = logging.getLogger("aira.auth")


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _sha256(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _normalize_email(email: str) -> str:
    cleaned = email.strip().lower()
    if "@" not in cleaned or "." not in cleaned.split("@")[-1]:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    return cleaned


def _display_name_from_email(email: str) -> str:
    local = email.split("@")[0].replace(".", " ").replace("_", " ").replace("-", " ").strip()
    return local.title() if local else "Friend"


def _build_otp_email_html(code: str) -> str:
    return f"""
    <div style="font-family:Inter,Arial,sans-serif;max-width:460px;margin:0 auto;padding:28px;border:1px solid #fce7f3;border-radius:20px;background:#fff;">
      <h2 style="margin:0 0 8px;color:#db2777;">Your Aira verification code</h2>
      <p style="margin:0 0 20px;color:#475569;font-size:14px;">
        Enter this 6-digit code in Aira to sign in. It expires in {settings.otp_ttl_minutes} minutes.
      </p>
      <div style="font-size:32px;font-weight:700;letter-spacing:10px;text-align:center;padding:16px;border-radius:14px;background:#fdf2f8;color:#be185d;">
        {code}
      </div>
      <p style="margin:20px 0 0;color:#94a3b8;font-size:12px;">
        If you didn't request this code, you can safely ignore this email.
      </p>
    </div>
    """


def _send_via_resend(email: str, code: str) -> bool:
    if not settings.resend_api_key:
        return False
    try:
        import httpx

        res = httpx.post(
            "https://api.resend.com/emails",
            headers={
                "Authorization": f"Bearer {settings.resend_api_key}",
                "Content-Type": "application/json",
            },
            json={
                "from": settings.mail_from,
                "to": [email],
                "subject": f"{code} is your Aira sign-in code",
                "html": _build_otp_email_html(code),
            },
            timeout=8.0,
        )
        res.raise_for_status()
        logger.info("OTP email sent via Resend to %s", email)
        return True
    except Exception as exc:
        logger.warning("Resend OTP delivery failed for %s: %s", email, exc)
        return False


def _send_via_sendgrid(email: str, code: str) -> bool:
    if not settings.sendgrid_api_key:
        return False
    try:
        import httpx

        res = httpx.post(
            "https://api.sendgrid.com/v3/mail/send",
            headers={
                "Authorization": f"Bearer {settings.sendgrid_api_key}",
                "Content-Type": "application/json",
            },
            json={
                "personalizations": [{"to": [{"email": email}]}],
                "from": {"email": settings.mail_from},
                "subject": f"{code} is your Aira sign-in code",
                "content": [{"type": "text/html", "value": _build_otp_email_html(code)}],
            },
            timeout=8.0,
        )
        res.raise_for_status()
        logger.info("OTP email sent via SendGrid to %s", email)
        return True
    except Exception as exc:
        logger.warning("SendGrid OTP delivery failed for %s: %s", email, exc)
        return False


def _send_via_smtp(email: str, code: str) -> bool:
    if not settings.smtp_configured:
        return False

    msg = EmailMessage()
    msg["Subject"] = f"{code} is your Aira sign-in code"
    msg["From"] = settings.mail_from
    msg["To"] = email
    msg.set_content(
        f"Your Aira verification code is: {code}\n\n"
        f"It expires in {settings.otp_ttl_minutes} minutes."
    )
    msg.add_alternative(_build_otp_email_html(code), subtype="html")

    try:
        if settings.smtp_port == 465 and not settings.smtp_tls:
            with smtplib.SMTP_SSL(
                settings.smtp_host,
                settings.smtp_port,
                context=ssl.create_default_context(),
                timeout=10,
            ) as server:
                server.login(settings.smtp_user, settings.smtp_password)
                server.send_message(msg)
        else:
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as server:
                if settings.smtp_tls:
                    server.starttls(context=ssl.create_default_context())
                server.login(settings.smtp_user, settings.smtp_password)
                server.send_message(msg)
        logger.info("OTP email sent via SMTP (%s) to %s", settings.smtp_host, email)
        return True
    except Exception as exc:
        logger.warning("SMTP OTP delivery failed for %s: %s", email, exc)
        return False


def _dispatch_otp_email(email: str, code: str) -> Tuple[bool, str]:
    """
    Attempt real email delivery via Resend -> SendGrid -> SMTP.
    Logs a clear warning when unconfigured so operators immediately know why emails aren't sent.
    """
    if settings.resend_api_key and _send_via_resend(email, code):
        return True, "resend"
    if settings.sendgrid_api_key and _send_via_sendgrid(email, code):
        return True, "sendgrid"
    if settings.smtp_configured and _send_via_smtp(email, code):
        return True, "smtp"

    if settings.email_delivery_mode == "unconfigured":
        logger.warning(
            "OTP email provider is NOT configured (missing SMTP_HOST/SMTP_USER/SMTP_PASSWORD, "
            "RESEND_API_KEY, or SENDGRID_API_KEY). OTP for %s was not emailed.",
            email,
        )
    return False, settings.email_delivery_mode


def create_otp_challenge(email: str) -> Dict[str, Optional[str]]:
    normalized = _normalize_email(email)
    code = f"{secrets.randbelow(1_000_000):06d}"
    magic_token = secrets.token_urlsafe(24)
    now = utc_now()
    expires_at = (now + timedelta(minutes=settings.otp_ttl_minutes)).isoformat()

    with db_session() as conn:
        conn.execute(
            "UPDATE otp_codes SET used = 1 WHERE email = ? AND used = 0",
            (normalized,),
        )
        conn.execute(
            """
            INSERT INTO otp_codes (id, email, code_hash, magic_token_hash, expires_at, used, created_at)
            VALUES (?, ?, ?, ?, ?, 0, ?)
            """,
            (
                str(uuid.uuid4()),
                normalized,
                _sha256(code),
                _sha256(magic_token),
                expires_at,
                now.isoformat(),
            ),
        )

    delivered, delivery_mode = _dispatch_otp_email(normalized, code)

    response: Dict[str, Optional[str]] = {
        "email": normalized,
        "provider": delivery_mode,
        "delivered": "true" if delivered else "false",
        "expiresAt": expires_at,
        "message": (
            f"Verification code emailed via {delivery_mode}."
            if delivered
            else (
                "Email provider not configured — using DEBUG_OTP dev echo."
                if settings.debug_otp
                else "Unable to send verification email. Configure SMTP_HOST/SMTP_USER/SMTP_PASSWORD."
            )
        ),
    }
    # Only expose dev_otp when DEBUG_OTP=true
    if settings.debug_otp and not delivered:
        response["dev_otp"] = code
        response["devCode"] = code
        response["devMagicToken"] = magic_token
    return response


def _issue_session(email: str, device_label: str = "Aira Client") -> Dict[str, object]:
    now = utc_now()
    expires_at = (now + timedelta(days=settings.session_ttl_days)).isoformat()
    raw_token = f"aira_{secrets.token_urlsafe(36)}"
    token_hash = _sha256(raw_token)

    with db_session() as conn:
        row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        if row is None:
            user_id = str(uuid.uuid4())
            display_name = _display_name_from_email(email)
            conn.execute(
                "INSERT INTO users (id, email, display_name, created_at) VALUES (?, ?, ?, ?)",
                (user_id, email, display_name, now.isoformat()),
            )
        else:
            user_id = row["id"]
            display_name = row["display_name"]

        conn.execute(
            """
            INSERT INTO sessions (id, user_id, token_hash, device_label, expires_at, revoked, created_at)
            VALUES (?, ?, ?, ?, ?, 0, ?)
            """,
            (str(uuid.uuid4()), user_id, token_hash, device_label, expires_at, now.isoformat()),
        )

    return {
        "accessToken": raw_token,
        "tokenType": "bearer",
        "expiresAt": expires_at,
        "user": {
            "id": user_id,
            "email": email,
            "displayName": display_name,
        },
    }


def verify_otp_challenge(
    email: str, code: str, device_label: str = "Aira Client"
) -> Dict[str, object]:
    normalized = _normalize_email(email)
    cleaned_code = code.strip()
    if len(cleaned_code) != 6 or not cleaned_code.isdigit():
        raise HTTPException(status_code=400, detail="Enter a 6-digit verification code.")

    now = utc_now()
    code_hash = _sha256(cleaned_code)

    with db_session() as conn:
        row = conn.execute(
            """
            SELECT * FROM otp_codes
            WHERE email = ? AND used = 0
            ORDER BY created_at DESC
            LIMIT 1
            """,
            (normalized,),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=401, detail="No active code found. Request a new code.")
        if datetime.fromisoformat(row["expires_at"]) < now:
            conn.execute("UPDATE otp_codes SET used = 1 WHERE id = ?", (row["id"],))
            raise HTTPException(status_code=401, detail="That code expired. Please request a new one.")
        if not secrets.compare_digest(row["code_hash"], code_hash):
            raise HTTPException(status_code=401, detail="Incorrect 6-digit code.")
        conn.execute("UPDATE otp_codes SET used = 1 WHERE id = ?", (row["id"],))

    return _issue_session(normalized, device_label=device_label)


def verify_magic_token(magic_token: str, device_label: str = "Aira Client") -> Dict[str, object]:
    token_hash = _sha256(magic_token.strip())
    now = utc_now()
    with db_session() as conn:
        row = conn.execute(
            """
            SELECT * FROM otp_codes
            WHERE magic_token_hash = ? AND used = 0
            ORDER BY created_at DESC
            LIMIT 1
            """,
            (token_hash,),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=401, detail="Invalid or already-used magic link.")
        if datetime.fromisoformat(row["expires_at"]) < now:
            conn.execute("UPDATE otp_codes SET used = 1 WHERE id = ?", (row["id"],))
            raise HTTPException(status_code=401, detail="Magic link has expired.")
        conn.execute("UPDATE otp_codes SET used = 1 WHERE id = ?", (row["id"],))
        email = row["email"]

    return _issue_session(email, device_label=device_label)


def _lookup_session(raw_token: str) -> Optional[Tuple[Dict[str, str], str]]:
    token_hash = _sha256(raw_token)
    with db_session() as conn:
        row = conn.execute(
            """
            SELECT s.id AS session_id, s.expires_at, s.revoked, u.id AS user_id, u.email, u.display_name
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token_hash = ?
            """,
            (token_hash,),
        ).fetchone()
        if row is None or row["revoked"]:
            return None
        if datetime.fromisoformat(row["expires_at"]) < utc_now():
            return None
        return (
            {
                "id": row["user_id"],
                "email": row["email"],
                "displayName": row["display_name"],
            },
            row["session_id"],
        )


def revoke_session(raw_token: str) -> None:
    token_hash = _sha256(raw_token)
    with db_session() as conn:
        conn.execute("UPDATE sessions SET revoked = 1 WHERE token_hash = ?", (token_hash,))


def get_current_user(authorization: Optional[str] = Header(default=None)) -> Dict[str, str]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization header.",
        )
    raw_token = authorization.split(" ", 1)[1].strip()
    found = _lookup_session(raw_token)
    if found is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or revoked. Please sign in again.",
        )
    return found[0]
