import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { motion } from 'framer-motion';
import {
  isSpeechRecognitionSupported,
  startPushToTalk,
} from '../services/audio';
import type { ChatMessage } from '../types/app';

interface AssistantChatViewProps {
  messages: ChatMessage[];
  thinking: boolean;
  ttsEnabled: boolean;
  muted: boolean;
  micConsented: boolean;
  userName: string;
  onSendMessage: (text: string) => Promise<void>;
  onToggleTts: () => void;
  onRequestMicConsent: () => void;
  onOpenTasks: () => void;
  onOpenTalkMode: () => void;
}

const STARTER_PROMPTS = [
  'Explain recursion simply with an analogy',
  'Brainstorm 3 calm evening routines',
  'Remind me to review sprint notes at 5 pm urgent',
  'Help me plan a focused 2-hour study block',
];

export const AssistantChatView: React.FC<AssistantChatViewProps> = ({
  messages,
  thinking,
  ttsEnabled,
  muted,
  micConsented,
  userName,
  onSendMessage,
  onToggleTts,
  onRequestMicConsent,
  onOpenTasks,
  onOpenTalkMode,
}) => {
  const [draft, setDraft] = useState('');
  const [listening, setListening] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, thinking]);

  useEffect(() => () => stopRef.current?.(), []);

  const submitText = async (text: string) => {
    const cleaned = text.trim();
    if (!cleaned || thinking) return;
    setDraft('');
    await onSendMessage(cleaned);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitText(draft);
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
      setMicError('Speech recognition (STT) is unavailable in this browser.');
      return;
    }
    setListening(true);
    stopRef.current = startPushToTalk({
      onTranscript: (text) => setDraft((prev) => (prev ? `${prev} ${text}` : text)),
      onError: (msg) => setMicError(msg),
      onEnd: () => setListening(false),
    });
  };

  return (
    <section className="flex min-h-[calc(100vh-148px)] w-full flex-col overflow-hidden rounded-[28px] border border-pink-100/90 bg-white/80 shadow-[0_24px_64px_-32px_rgba(219,39,119,0.2)] backdrop-blur-xl">
      {/* Subtle chat sub-header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-pink-100/70 px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="relative h-10 w-10 overflow-hidden rounded-full border border-pink-200 bg-gradient-to-b from-pink-100 to-violet-50 p-0.5 shadow-sm">
            <img
              src="/aira/idle.png"
              alt="Aira avatar"
              className="h-full w-full object-contain"
            />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Chat with Aira
            </h2>
            <p className="text-xs text-slate-500">
              Ask anything, brainstorm, study, or create reminders naturally
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenTalkMode}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-fuchsia-500 via-pink-500 to-rose-400 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm shadow-pink-200 transition hover:brightness-105"
          >
            <Mic className="h-3.5 w-3.5" />
            Talk with Aira
          </button>
          <button
            type="button"
            onClick={onOpenTasks}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-pink-200/80 bg-pink-50/70 px-3 py-1.5 text-xs font-medium text-pink-700 transition hover:bg-pink-100/80"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            View Tasks
          </button>
          <button
            type="button"
            onClick={onToggleTts}
            title={ttsEnabled && !muted ? 'Mute TTS voice' : 'Enable TTS voice'}
            className={`cursor-pointer rounded-full border p-2 transition ${
              ttsEnabled && !muted
                ? 'border-pink-200 bg-pink-50 text-pink-600'
                : 'border-slate-200 bg-white text-slate-400 hover:text-slate-700'
            }`}
          >
            {ttsEnabled && !muted ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Scrollable conversation feed */}
      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-6 sm:px-8">
        {messages.length <= 1 && (
          <div className="mx-auto flex max-w-xl flex-col items-center pt-4 text-center">
            <div className="mb-3 flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-b from-pink-100/90 via-fuchsia-50 to-white p-2 shadow-inner">
              <img
                src="/aira/speaking.png"
                alt="Aira greeting"
                className="h-full w-full object-contain drop-shadow-[0_10px_14px_rgba(236,72,153,0.22)]"
              />
            </div>
            <h3 className="text-xl font-semibold tracking-tight text-slate-900">
              How can I help today, {userName}?
            </h3>
            <p className="mt-1.5 text-sm text-slate-500">
              Talk freely like an AI assistant — or say &ldquo;Remind me to…&rdquo; to schedule tasks automatically.
            </p>
            <div className="mt-5 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void submitText(prompt)}
                  className="group flex cursor-pointer items-center justify-between gap-2 rounded-2xl border border-pink-100 bg-white/90 px-4 py-3 text-left text-xs font-medium text-slate-700 shadow-sm transition hover:border-pink-300 hover:bg-pink-50/60"
                >
                  <span>{prompt}</span>
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-pink-300 transition group-hover:text-pink-500" />
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <motion.div
            key={msg.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {msg.role === 'aira' && (
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-pink-200 bg-pink-50 p-0.5">
                <img
                  src="/aira/idle.png"
                  alt="Aira"
                  className="h-full w-full object-contain"
                />
              </div>
            )}
            <div
              className={`max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
                msg.role === 'user'
                  ? 'bg-gradient-to-br from-pink-500 via-fuchsia-500 to-rose-400 text-white'
                  : 'border border-pink-100/90 bg-white text-slate-700'
              }`}
            >
              <p className="whitespace-pre-wrap">{msg.text}</p>
              <span
                className={`mt-1.5 block text-[10px] ${
                  msg.role === 'user' ? 'text-pink-100' : 'text-slate-400'
                }`}
              >
                {new Date(msg.timestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
          </motion.div>
        ))}

        {thinking && (
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-full border border-pink-200 bg-pink-50 p-0.5">
              <img src="/aira/flying.png" alt="Aira thinking" className="h-full w-full object-contain" />
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-2xl border border-pink-100 bg-white px-4 py-3 text-xs text-slate-500 shadow-sm">
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-pink-400" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-fuchsia-400 [animation-delay:120ms]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-violet-400 [animation-delay:240ms]" />
            </div>
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Modern pill composer */}
      <div className="border-t border-pink-100/70 bg-white/75 px-4 py-4 sm:px-6">
        {micError && (
          <p className="mb-2 rounded-xl bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
            {micError}
          </p>
        )}
        <form
          onSubmit={handleSubmit}
          className="mx-auto flex max-w-3xl items-center gap-2 rounded-2xl border border-pink-200/80 bg-white px-2.5 py-2 shadow-[0_8px_24px_-12px_rgba(219,39,119,0.22)] focus-within:border-pink-400"
        >
          <button
            type="button"
            onClick={handleMicToggle}
            title={
              micConsented
                ? listening
                  ? 'Stop listening'
                  : 'Push to talk (STT)'
                : 'Enable mic consent in Settings'
            }
            className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl transition ${
              listening
                ? 'bg-rose-500 text-white shadow-sm'
                : micConsented
                  ? 'bg-pink-50 text-pink-600 hover:bg-pink-100'
                  : 'bg-slate-50 text-slate-400 hover:text-slate-600'
            }`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>

          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Message Aira… (e.g. ask a question or say 'Remind me to study at 6 pm')"
            className="w-full bg-transparent px-2 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none"
          />

          <button
            type="submit"
            disabled={thinking || !draft.trim()}
            aria-label="Send message"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 via-pink-500 to-rose-400 text-white shadow-sm transition hover:brightness-105 disabled:opacity-45"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </section>
  );
};
