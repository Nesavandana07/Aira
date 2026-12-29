import React, { useState } from 'react';
import { ArrowRight, KeyRound, Mail, Sparkles, WifiOff } from 'lucide-react';
import { apiClient, type OtpRequestResponse } from '../services/api';
import { platform } from '../platform';
import type { AuthSession } from '../types/app';

interface AuthScreenProps {
  backendOnline: boolean;
  onAuthenticated: (session: AuthSession) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  backendOnline,
  onAuthenticated,
}) => {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState<OtpRequestResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleaned = email.trim().toLowerCase();
    if (!cleaned.includes('@') || !cleaned.includes('.')) {
      setError('Please enter a valid email address.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiClient.requestOtp(cleaned);
      setChallenge(res);
      setStep('code');
      const otpEcho = res.dev_otp ?? res.devCode;
      if (otpEcho) {
        setCode(otpEcho);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} (You can also continue in Offline Guest Mode.)`
          : 'Backend unreachable. Continue in Offline Guest Mode.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (code.trim().length !== 6) {
      setError('Enter the 6-digit code sent to your email.');
      return;
    }
    setBusy(true);
    try {
      const session = await apiClient.verifyOtp(email.trim(), code.trim(), platform.label);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyMagic = async () => {
    if (!challenge?.devMagicToken) return;
    setError(null);
    setBusy(true);
    try {
      const session = await apiClient.verifyMagic(challenge.devMagicToken, platform.label);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Magic link verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGuestMode = () => {
    const guestEmail = email.trim().toLowerCase() || 'guest@aira.local';
    onAuthenticated({
      accessToken: 'local-guest-session',
      expiresAt: new Date(Date.now() + 365 * 24 * 3600_000).toISOString(),
      user: {
        id: 'guest-local',
        email: guestEmail,
        displayName: guestEmail === 'guest@aira.local' ? 'Guest' : guestEmail.split('@')[0],
      },
      mode: 'guest',
    });
  };

  return (
    <div className="aira-stage-bg flex min-h-screen w-full items-center justify-center p-6">
      <div className="w-full max-w-md rounded-3xl border border-pink-200/80 bg-white/92 p-7 shadow-[0_24px_60px_-20px_rgba(190,24,93,0.22)] backdrop-blur-md">
        <div className="flex flex-col items-center text-center">
          <div className="relative mb-3 flex h-28 w-28 items-center justify-center rounded-full bg-gradient-to-b from-pink-100/80 to-violet-100/60 p-2 shadow-inner">
            <img
              src="/aira/idle.png"
              alt="Aira"
              className="h-full w-full object-contain drop-shadow-[0_10px_14px_rgba(236,72,153,0.22)]"
            />
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-pink-200 bg-pink-50 px-3 py-0.5 text-[11px] font-semibold text-pink-600">
            <Sparkles className="h-3 w-3" />
            {platform.label}
          </span>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-900">
            Welcome to Aira
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Passwordless email sign-in. Your session stays stored securely on this device.
          </p>
        </div>

        <div className="mt-4 flex items-center justify-center gap-2 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${
              backendOnline
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-700'
            }`}
          >
            {backendOnline ? (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                FastAPI connected
              </>
            ) : (
              <>
                <WifiOff className="h-3 w-3" />
                Offline — Guest Mode ready
              </>
            )}
          </span>
        </div>

        {step === 'email' ? (
          <form onSubmit={handleRequestOtp} className="mt-6 space-y-3">
            <label className="block text-xs font-medium text-slate-600" htmlFor="aira-email">
              Email address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="aira-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2.5 pl-10 pr-3 text-sm text-slate-800 focus:border-pink-300 focus:bg-white focus:outline-none"
              />
            </div>

            {error && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-500 via-pink-500 to-rose-400 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-pink-200/80 transition hover:brightness-105 disabled:opacity-60"
            >
              {busy ? 'Sending code…' : 'Send 6-digit OTP code'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="mt-6 space-y-3">
            <div className="rounded-xl border border-pink-100 bg-pink-50/60 px-3.5 py-2.5 text-xs text-pink-800">
              <p>{challenge?.message}</p>
              {(challenge?.dev_otp || challenge?.devCode) && (
                <p className="mt-1 font-semibold">
                  DEBUG_OTP:{' '}
                  <code className="rounded bg-white px-1.5 py-0.5">
                    {challenge.dev_otp ?? challenge.devCode}
                  </code>
                </p>
              )}
            </div>

            <label className="block text-xs font-medium text-slate-600" htmlFor="aira-otp">
              6-digit verification code for <span className="font-semibold">{email}</span>
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="aira-otp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2.5 pl-10 pr-3 text-center text-lg font-semibold tracking-[0.35em] text-slate-800 focus:border-pink-300 focus:bg-white focus:outline-none"
              />
            </div>

            {error && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-500 via-pink-500 to-rose-400 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-pink-200/80 transition hover:brightness-105 disabled:opacity-60"
            >
              {busy ? 'Verifying…' : 'Verify & Sign In'}
            </button>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setStep('email');
                  setError(null);
                }}
                className="cursor-pointer text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                Use another email
              </button>
              {challenge?.devMagicToken && (
                <button
                  type="button"
                  onClick={handleVerifyMagic}
                  disabled={busy}
                  className="cursor-pointer text-xs font-semibold text-pink-600 hover:text-pink-700"
                >
                  Use Magic Link (dev)
                </button>
              )}
            </div>
          </form>
        )}

        <div className="mt-5 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={handleGuestMode}
            className="w-full cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-pink-200 hover:bg-pink-50/50 hover:text-pink-700"
          >
            Continue in Offline / Local Guest Mode
          </button>
          <p className="mt-2 text-center text-[11px] text-slate-400">
            Tokens are stored via OS secure storage (Tauri) or AES-GCM encrypted IndexedDB — never plain localStorage.
          </p>
        </div>
      </div>
    </div>
  );
};
