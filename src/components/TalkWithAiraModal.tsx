import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Mic, MicOff, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
import {
  isSpeechRecognitionSupported,
  startPushToTalk,
} from '../services/audio';
import type { AiraEmotion, AiraGesture } from '../types/aira';

interface TalkWithAiraModalProps {
  open: boolean;
  emotion: AiraEmotion;
  gesture: AiraGesture;
  thinking: boolean;
  lastReply: string;
  micConsented: boolean;
  ttsEnabled: boolean;
  muted: boolean;
  sparkleBurstKey: number;
  onUserSpoke: (transcript: string) => Promise<void>;
  onListeningChange: (listening: boolean, amplitude: number) => void;
  onToggleTts: () => void;
  onRequestMicConsent: () => void;
  onClose: () => void;
}

export const TalkWithAiraModal: React.FC<TalkWithAiraModalProps> = ({
  open,
  emotion,
  gesture,
  thinking,
  lastReply,
  micConsented,
  ttsEnabled,
  muted,
  sparkleBurstKey,
  onUserSpoke,
  onListeningChange,
  onToggleTts,
  onRequestMicConsent,
  onClose,
}) => {
  const [listening, setListening] = useState(false);
  const [amplitude, setAmplitude] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [lastHeard, setLastHeard] = useState('');

  const stopSttRef = useRef<(() => void) | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const cleanupAudio = () => {
    stopSttRef.current?.();
    stopSttRef.current = null;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAmplitude(0);
    setListening(false);
    onListeningChange(false, 0);
  };

  useEffect(() => {
    if (!open) cleanupAudio();
    return cleanupAudio;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const startAmplitudeMeter = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((sum, v) => sum + v, 0) / Math.max(1, data.length);
        const norm = Math.min(1, avg / 75);
        setAmplitude(norm);
        onListeningChange(true, norm);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // STT can still proceed even if the analyser meter isn't available
    }
  };

  const handleToggleMic = async () => {
    setError(null);
    if (listening) {
      cleanupAudio();
      return;
    }
    if (!micConsented) {
      onRequestMicConsent();
      return;
    }
    if (!isSpeechRecognitionSupported()) {
      setError('Speech recognition is not supported in this browser/webview.');
      return;
    }

    setListening(true);
    onListeningChange(true, 0.15);
    void startAmplitudeMeter();

    stopSttRef.current = startPushToTalk({
      onTranscript: (text) => {
        setLastHeard(text);
        cleanupAudio();
        void onUserSpoke(text);
      },
      onError: (msg) => {
        setError(msg);
        cleanupAudio();
      },
      onEnd: () => {
        cleanupAudio();
      },
    });
  };

  const poseSrc =
    gesture === 'point'
      ? '/aira/pointing.png'
      : thinking
        ? '/aira/flying.png'
        : listening
          ? '/aira/idle.png'
          : '/aira/speaking.png';

  const stageAnimate = (() => {
    if (gesture === 'celebrate') {
      return { y: [0, -24, 0, -18, 0], rotate: [-5, 5, -5, 5, 0], scale: [1, 1.09, 1] };
    }
    if (gesture === 'wave') {
      return { y: [0, -10, 0], rotate: [-7, 7, -6, 6, 0], scale: 1.03 };
    }
    if (gesture === 'nod') {
      return { y: [0, 8, -4, 6, 0], scaleY: [1, 0.96, 1.03, 0.98, 1] };
    }
    if (listening || gesture === 'listen_tilt') {
      return {
        y: [0, -6 - amplitude * 14, 0],
        rotate: 6 + amplitude * 6,
        scale: 1.04 + amplitude * 0.1,
      };
    }
    if (thinking) {
      return { y: [0, -14, 0], rotate: [-4, 4, -4], scale: 1.02 };
    }
    return { y: [0, -10, 0], rotate: [-2, 2, -2], scale: 1.02 };
  })();

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="talk-with-aira-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[80] flex flex-col items-center justify-between bg-[#0f0c1a]/92 px-6 py-8 text-white backdrop-blur-xl"
        >
          {/* Top bar */}
          <div className="flex w-full max-w-3xl items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-2.5 w-2.5 rounded-full bg-pink-400 shadow-[0_0_12px_rgba(244,114,182,0.95)]" />
              <span className="text-sm font-semibold tracking-wide text-pink-100">
                Talk with Aira
              </span>
              <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-pink-200">
                {emotion} · {gesture.replace('_', ' ')}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleTts}
                aria-label="Toggle voice output"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/10 text-pink-100 hover:bg-white/20"
              >
                {ttsEnabled && !muted ? (
                  <Volume2 className="h-4 w-4" />
                ) : (
                  <VolumeX className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  cleanupAudio();
                  onClose();
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-rose-300/30 bg-rose-500/20 px-4 py-2 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
              >
                <X className="h-3.5 w-3.5" />
                Stop / Exit Talk Mode
              </button>
            </div>
          </div>

          {/* Interactive animated stage */}
          <div className="relative flex flex-1 flex-col items-center justify-center">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute h-80 w-80 rounded-full bg-gradient-to-tr from-pink-500/30 via-fuchsia-400/20 to-violet-500/30 blur-3xl transition-transform duration-150"
              style={{ transform: `scale(${1 + amplitude * 0.45})` }}
            />

            {/* Extra celebration sparkles */}
            {sparkleBurstKey > 0 && (
              <motion.div
                key={`talk-burst-${sparkleBurstKey}`}
                aria-hidden="true"
                className="pointer-events-none absolute flex items-center justify-center"
                initial={{ opacity: 1 }}
                animate={{ opacity: 0 }}
                transition={{ duration: 0.9 }}
              >
                {[0, 60, 120, 180, 240, 300].map((deg) => {
                  const rad = (deg * Math.PI) / 180;
                  return (
                    <motion.span
                      key={deg}
                      initial={{ x: 0, y: 0, scale: 0.6 }}
                      animate={{ x: Math.cos(rad) * 140, y: Math.sin(rad) * 140, scale: 1.3 }}
                      transition={{ duration: 0.85, ease: 'easeOut' }}
                      className="absolute h-3 w-3 rounded-full bg-pink-200 shadow-[0_0_12px_rgba(244,114,182,1)]"
                    />
                  );
                })}
              </motion.div>
            )}

            <motion.div
              animate={stageAnimate}
              transition={
                listening
                  ? { type: 'spring', stiffness: 200, damping: 16 }
                  : { duration: gesture === 'celebrate' ? 0.9 : 1.7, repeat: Infinity, ease: 'easeInOut' }
              }
              className="relative h-72 w-72 sm:h-80 sm:w-80"
            >
              <img
                src={poseSrc}
                alt="Aira talking"
                className="h-full w-full select-none object-contain drop-shadow-[0_0_38px_rgba(244,114,182,0.5)]"
              />
            </motion.div>

            {/* Caption / AI reply */}
            <div className="mt-4 max-w-xl text-center">
              {thinking ? (
                <p className="inline-flex items-center gap-2 text-sm text-violet-200">
                  <Sparkles className="h-4 w-4 animate-spin" />
                  Aira is thinking…
                </p>
              ) : (
                <p className="text-base leading-relaxed text-pink-50 sm:text-lg">
                  {lastReply || 'Tap the mic and ask me anything — I answer with real AI replies, never parroting.'}
                </p>
              )}
              {lastHeard && (
                <p className="mt-2 text-xs text-white/50">You said: “{lastHeard}”</p>
              )}
              {error && (
                <p className="mt-2 rounded-xl bg-rose-500/20 px-3 py-1.5 text-xs text-rose-200">
                  {error}
                </p>
              )}
            </div>
          </div>

          {/* Bottom live mic button */}
          <div className="flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={() => void handleToggleMic()}
              className={`flex h-20 w-20 cursor-pointer items-center justify-center rounded-full shadow-2xl transition active:scale-95 ${
                listening
                  ? 'bg-rose-500 text-white shadow-rose-500/50 ring-8 ring-rose-400/30'
                  : 'bg-gradient-to-br from-fuchsia-500 via-pink-500 to-rose-400 text-white shadow-pink-500/40 hover:brightness-105'
              }`}
            >
              {listening ? <MicOff className="h-8 w-8" /> : <Mic className="h-8 w-8" />}
            </button>
            <p className="text-xs text-white/60">
              {listening
                ? 'Listening… speak naturally (tap to stop)'
                : micConsented
                  ? 'Tap to talk with Aira'
                  : 'Tap to enable microphone consent in Settings'}
            </p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
