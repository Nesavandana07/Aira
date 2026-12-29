# Aira — AI Fairy Personal Companion

A single **Tauri v2 + React + TypeScript** codebase targeting both **Windows** (transparent always-on-top desktop overlay) and **Android** (mobile companion with local notifications), paired with a **Python + FastAPI + SQLite** backend.

## Folder Structure

```text
Aira/
├── public/aira/                 # Transparent extracted pose PNGs + manifest.json
├── scripts/slice_aira_sheet.py  # Pillow/NumPy/SciPy (+ optional rembg) asset slicer
├── backend/                     # Python FastAPI + SQLite + OTP Auth + NLP + Scheduler
│   ├── main.py
│   ├── auth.py                  # Email-only 6-digit OTP + Magic Link + Supabase/Firebase hooks
│   ├── nlp.py                   # Ollama -> Gemini -> deterministic fallback parser
│   ├── scheduler.py             # Rolls past-due uncompleted tasks to `missed`
│   ├── database.py
│   ├── config.py
│   └── test_backend.py          # Smoke tests for OTP, NL parsing, missed rollover
├── src-tauri/                   # Tauri v2 desktop & Android configuration
│   ├── tauri.conf.json
│   ├── tauri.windows.conf.json  # Frameless, transparent, always-on-top overlay
│   ├── tauri.android.conf.json  # Standard companion window (no arbitrary 3rd-party overlay)
│   ├── capabilities/            # default.json, desktop.json, mobile.json
│   └── src/lib.rs               # Tray, Alt+Space hotkey, click-through, keyring, allowlist launcher
└── src/
    ├── platform/                # OS-aware adapters: desktop.ts, mobile.ts, web.ts
    ├── services/                # api.ts, db.ts (IndexedDB), audio.ts (Web Audio + TTS + STT), nlpLocal.ts
    ├── components/              # AiraCharacter, AuthScreen, ChatVoiceDrawer, TaskWorkspace, SettingsDrawer, QaDemoPanel
    ├── types/                   # aira.ts, app.ts
    └── App.tsx
```

## Quick Start (Web + FastAPI)

1. **Copy env files (optional):**
   - `cp .env.example .env`
   - `cp backend/.env.example backend/.env`

2. **Start FastAPI backend:**
   ```powershell
   cd backend
   pip install -r requirements.txt
   uvicorn main:app --reload --port 8000
   ```
   Run backend smoke test:
   ```powershell
   python backend/test_backend.py
   ```

3. **Start React frontend:**
   ```powershell
   npm install
   npm run dev
   ```
   Open `http://localhost:5173`.
   - First launch shows the **email-only 6-digit OTP** screen (with local dev OTP echo when `AIRA_OTP_DEV_ECHO=true`) and an **Offline / Local Guest Mode** button.
   - Relaunching logs you in automatically from the secure vault (`OS keyring` on Tauri desktop, `AES-GCM encrypted IndexedDB` on web).

## Verification Commands

```powershell
# TypeScript check
npx tsc --noEmit

# Production web build
npm run build

# FastAPI backend smoke test
python backend/test_backend.py
```

## Tauri v2 Desktop (Windows) & Android Build Commands

> **Prerequisite:** Install Rust (`rustup`), MSVC Build Tools (Windows), and Android Studio + NDK (`ANDROID_HOME` / `NDK_HOME`) for Android targets.

```powershell
# Install Tauri v2 CLI (dev dependency or global)
npm install -D @tauri-apps/cli@^2

# Windows Desktop Overlay (dev & build)
npx tauri dev --config src-tauri/tauri.windows.conf.json
npx tauri build --config src-tauri/tauri.windows.conf.json

# Android Mobile Companion (init once, then dev / build)
npx tauri android init
npx tauri android dev --config src-tauri/tauri.android.conf.json
npx tauri android build --config src-tauri/tauri.android.conf.json
```

## QA Checklist (via built-in QA / Demo Panel)

1. **Email-OTP → Auto-Login:** Sign in with email + 6-digit code, refresh the page, verify automatic login without re-prompting.
2. **App-Open Welcome Flight:** Click **App-Open Welcome Flight** — Aira flies in (`flying_in` → `speaking`), plays sparkles + chime, and greets you with task counts.
3. **Natural-Language Task + 5 PM Reminder:** Enter `"Remind me to review sprint notes at 5 pm urgent"`, then click **5 PM Reminder (Sparkles + Chime + TTS)** to verify chime, sparkles, TTS, and **Open Task / Remind Later / Already Completed**.
4. **Missed-Task Rollover:** Click **Test Missed Rollover** — seeds a past-due task, runs the scheduler rollover, and moves it to the **Missed** tab.
5. **Android Notification Tap:** Click **Simulate Android Notif Tap** to verify summon behavior on notification click.
