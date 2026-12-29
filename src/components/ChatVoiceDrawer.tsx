import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  isSpeechRecognitionSupported,
  startPushToTalk,
} from '../services/audio';
import type { ChatMessage } from '../types/app';

interface ChatVoiceDrawerProps {
  open: boolean;
  messages: ChatMessage[];
  ttsEnabled: boolean;
  muted: boolean;
  micConsented: boolean;
  onToggleTts: () => void;
  onRequestMicConsent: () => void;
  onSendMessage: (text: string) => void;
  onClose: () => void;
}

export const ChatVoiceDrawer: React.FC<ChatVoiceDrawerProps> = ({
  open,
  messages,
  ttsEnabled,
  muted,
  micConsented,
  onToggleTts,
  onRequestMicConsent,
  onSendMessage,
  onClose,
}) => {
  const [draft, setDraft] = useState('');
  const [listening, setListening] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open]);

  useEffect(() => {
    return () => {
      stopRef.current?.();
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned) return;
    onSendMessage(cleaned);
    setDraft('');
  };

  const handleMicToggle = () => {
    setMicError(null);
    if (listening) {
      stopRef.current?.();
      setListening(false);
      return;
    }
    if (!micConsented) {
      onRequestMicConsent();
      return;
    }
    if (!isSpeechRecognitionSupported()) {
      setMicError('Voice input (STT) is unavailable in this browser/webview.');
      return;
    }
    setListening(true);
    stopRef.current = startPushToTalk({
      onTranscript: (text) => {
        setDraft((prev) => (prev ? `${prev} ${text}` : text));
      },
      onError: (msg) => setMicError(msg),
      onEnd: () => setListening(false),
    });
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ opacity: 0, x: 24, scale: 0.97 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: 24, scale: 0.97 }}
          transition={{ type: 'spring', stiffness: 260, damping: 24 }}
          className="pointer-events-auto fixed bottom-6 right-6 top-6 z-[60] flex w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-3xl border border-pink-200/80 bg-white/95 shadow-[0_24px_64px_-20px_rgba(168,85,247,0.3)] backdrop-blur-md"
        >
          <header className="flex items-center justify-between border-b border-pink-100 px-4 py-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-pink-100 to-violet-100 text-pink-600">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-800">Aira Chat &amp; Voice</h3>
                <p className="text-[11px] text-slate-500">
                  {listening ? 'Listening…' : 'Mic only active when pressed'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onToggleTts}
                title={ttsEnabled && !muted ? 'Disable voice (TTS)' : 'Enable voice (TTS)'}
                className={`cursor-pointer rounded-xl p-2 transition ${
                  ttsEnabled && !muted
                    ? 'bg-pink-50 text-pink-600 hover:bg-pink-100'
                    : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                }`}
              >
                {ttsEnabled && !muted ? (
                  <Volume2 className="h-4 w-4" />
                ) : (
                  <VolumeX className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close chat drawer"
                className="cursor-pointer rounded-xl p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-4">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-gradient-to-r from-pink-500 to-rose-400 text-white shadow-sm'
                      : 'border border-pink-100 bg-pink-50/70 text-slate-700'
                  }`}
                >
                  <p>{msg.text}</p>
                  <span
                    className={`mt-1 block text-[10px] ${
                      msg.role === 'user' ? 'text-pink-100' : 'text-slate-400'
                    }`}
                  >
                    {new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-pink-100 p-3">
            {micError && (
              <p className="mb-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
                {micError}
              </p>
            )}
            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleMicToggle}
                title={
                  micConsented
                    ? listening
                      ? 'Stop listening'
                      : 'Push to talk (STT)'
                    : 'Enable mic consent in Settings to use voice input'
                }
                className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition ${
                  listening
                    ? 'border-rose-300 bg-rose-500 text-white shadow-sm'
                    : micConsented
                      ? 'border-pink-200 bg-pink-50 text-pink-600 hover:bg-pink-100'
                      : 'border-slate-200 bg-slate-50 text-slate-400 hover:text-slate-600'
                }`}
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder='Try "Remind me to review notes at 5 pm"'
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-pink-300 focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Send message"
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 to-pink-500 text-white shadow-sm transition hover:brightness-105"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
