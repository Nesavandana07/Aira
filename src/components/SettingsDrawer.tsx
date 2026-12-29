import React from 'react';
import { ExternalLink, Mic, ShieldCheck, Volume2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { platform } from '../platform';
import type { AllowlistedTarget, AppSettings } from '../types/app';

interface SettingsDrawerProps {
  open: boolean;
  settings: AppSettings;
  backendHealth: {
    emailDelivery?: string;
    smtpConfigured?: boolean;
    debugOtp?: boolean;
    llmConfigured?: boolean;
    llmProvider?: string;
  } | null;
  onChange: (patch: Partial<AppSettings>) => void;
  onToggleAllowlist: (id: string) => void;
  onLaunchTarget: (target: AllowlistedTarget) => void;
  onReplayIntro: () => void;
  onClose: () => void;
}

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  open,
  settings,
  backendHealth,
  onChange,
  onToggleAllowlist,
  onLaunchTarget,
  onReplayIntro,
  onClose,
}) => {
  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 24 }}
          transition={{ type: 'spring', stiffness: 260, damping: 24 }}
          className="pointer-events-auto fixed bottom-6 right-6 top-6 z-[60] flex w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-3xl border border-pink-200/80 bg-white/95 shadow-[0_24px_64px_-20px_rgba(168,85,247,0.3)] backdrop-blur-md"
        >
          <header className="flex items-center justify-between border-b border-pink-100 px-5 py-3.5">
            <div>
              <h3 className="text-sm font-semibold text-slate-800">Settings &amp; Permissions</h3>
              <p className="text-[11px] text-slate-500">{platform.label}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="cursor-pointer rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
            {/* Audio & TTS */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 font-semibold text-slate-800">
                <Volume2 className="h-4 w-4 text-pink-500" />
                Audio &amp; Voice (TTS)
              </div>
              <label className="flex items-center justify-between">
                <span className="text-slate-600">Mute chimes &amp; speech</span>
                <input
                  type="checkbox"
                  checked={settings.muted}
                  onChange={(e) => onChange({ muted: e.target.checked })}
                  className="h-4 w-4 accent-pink-500"
                />
              </label>
              <label className="flex items-center justify-between">
                <span className="text-slate-600">Enable TTS voice reminders</span>
                <input
                  type="checkbox"
                  checked={settings.ttsEnabled}
                  onChange={(e) => onChange({ ttsEnabled: e.target.checked })}
                  className="h-4 w-4 accent-pink-500"
                />
              </label>
              <div>
                <div className="mb-1 flex justify-between text-slate-500">
                  <span>Volume</span>
                  <span>{Math.round(settings.volume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.volume}
                  onChange={(e) => onChange({ volume: Number(e.target.value) })}
                  className="w-full accent-pink-500"
                />
              </div>
            </div>

            {/* Mic Consent (off by default) */}
            <div className="space-y-3 border-t border-slate-100 pt-4">
              <div className="flex items-center gap-2 font-semibold text-slate-800">
                <Mic className="h-4 w-4 text-pink-500" />
                Microphone Consent
              </div>
              <label className="flex items-start justify-between gap-3">
                <span className="text-slate-600">
                  Allow push-to-talk (STT). Off by default until you consent.
                </span>
                <input
                  type="checkbox"
                  checked={settings.pushToTalkConsent}
                  onChange={(e) => onChange({ pushToTalkConsent: e.target.checked })}
                  className="mt-0.5 h-4 w-4 accent-pink-500"
                />
              </label>
              <label className="flex items-start justify-between gap-3">
                <span className="text-slate-600">
                  Optional wake-word mode (Windows desktop only, opt-in).
                </span>
                <input
                  type="checkbox"
                  checked={settings.wakeWordEnabled}
                  disabled={!settings.pushToTalkConsent || !platform.capabilities.globalHotkey}
                  onChange={(e) => onChange({ wakeWordEnabled: e.target.checked })}
                  className="mt-0.5 h-4 w-4 accent-pink-500 disabled:opacity-40"
                />
              </label>
            </div>

            {/* Allowlisted Apps / URLs */}
            <div className="space-y-3 border-t border-slate-100 pt-4">
              <div className="flex items-center gap-2 font-semibold text-slate-800">
                <ShieldCheck className="h-4 w-4 text-pink-500" />
                Allowlisted Apps &amp; URLs
              </div>
              <p className="text-[11px] text-slate-500">
                Aira can only launch targets you explicitly approve below.
              </p>
              <div className="space-y-2">
                {settings.allowlist.map((target) => (
                  <div
                    key={target.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-700">{target.label}</p>
                      <p className="truncate text-[10px] text-slate-400">
                        {target.kind}: {target.value}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={target.approved}
                        onChange={() => onToggleAllowlist(target.id)}
                        title="Approve target"
                        className="h-4 w-4 accent-pink-500"
                      />
                      <button
                        type="button"
                        disabled={!target.approved}
                        onClick={() => onLaunchTarget(target)}
                        className="cursor-pointer rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:text-pink-600 disabled:cursor-not-allowed disabled:opacity-40"
                        title="Test launch"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Intro Splash Flight */}
            <div className="space-y-2.5 border-t border-slate-100 pt-4">
              <div className="font-semibold text-slate-800">Intro Flight</div>
              <label className="flex items-center justify-between gap-3">
                <span className="text-slate-600">Replay intro flight on launch</span>
                <input
                  type="checkbox"
                  checked={settings.replayIntroOnLaunch}
                  onChange={(e) => onChange({ replayIntroOnLaunch: e.target.checked })}
                  className="h-4 w-4 accent-pink-500"
                />
              </label>
              <button
                type="button"
                onClick={onReplayIntro}
                className="w-full cursor-pointer rounded-xl border border-pink-200 bg-pink-50 px-3 py-1.5 text-xs font-semibold text-pink-700 hover:bg-pink-100"
              >
                Replay Dark Splash Flight Now
              </button>
            </div>

            {/* Email OTP & Backend status */}
            <div className="space-y-1.5 rounded-2xl border border-violet-100 bg-violet-50/40 p-3 text-[11px] text-slate-600">
              <p className="font-semibold text-violet-800">Email OTP &amp; AI Backend</p>
              <p>
                <strong>Email delivery:</strong>{' '}
                {backendHealth
                  ? `${backendHealth.emailDelivery ?? 'unconfigured'}${backendHealth.smtpConfigured ? ' (SMTP ready)' : ''}`
                  : 'Offline / Guest'}
              </p>
              <p>
                <strong>DEBUG_OTP:</strong>{' '}
                {backendHealth ? (backendHealth.debugOtp ? 'Enabled (dev echo)' : 'Disabled') : '—'}
              </p>
              <p>
                <strong>AI Provider:</strong>{' '}
                {backendHealth ? (backendHealth.llmProvider ?? 'ollama/fallback') : '—'}
              </p>
            </div>

            {/* Platform info */}
            <div className="space-y-1 rounded-2xl border border-pink-100 bg-pink-50/50 p-3 text-[11px] text-slate-600">
              <p>
                <strong>Global hotkey:</strong> <code>{settings.globalHotkey}</code>
              </p>
              <p>
                <strong>Overlay pass-through:</strong>{' '}
                {platform.capabilities.overlayClickThrough ? 'Native Tauri Windows' : 'CSS pointer-events'}
              </p>
              <p>
                <strong>Token vault:</strong>{' '}
                {platform.capabilities.secureOsStorage ? 'OS Credential Store' : 'AES-GCM IndexedDB'}
              </p>
            </div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
