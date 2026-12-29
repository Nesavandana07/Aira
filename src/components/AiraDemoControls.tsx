import React from 'react';
import {
  BellRing,
  CornerDownLeft,
  Feather,
  Hand,
  MessageCircle,
  PlaneTakeoff,
  RotateCcw,
} from 'lucide-react';
import { AIRA_STATE_META, type AiraState } from '../types/aira';

interface AiraDemoControlsProps {
  currentState: AiraState;
  reminderActive: boolean;
  customMessage: string;
  onMessageChange: (value: string) => void;
  onSelectState: (state: AiraState) => void;
  onSimulateReminder: () => void;
  onReset: () => void;
  chatOpen: boolean;
  onToggleChat: () => void;
}

const STATE_BUTTONS: Array<{
  state: AiraState;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { state: 'idle', label: 'idle', icon: Feather },
  { state: 'flying_in', label: 'flying_in', icon: PlaneTakeoff },
  { state: 'speaking', label: 'speaking', icon: MessageCircle },
  { state: 'pointing', label: 'pointing', icon: Hand },
  { state: 'returning', label: 'returning', icon: CornerDownLeft },
];

export const AiraDemoControls: React.FC<AiraDemoControlsProps> = ({
  currentState,
  reminderActive,
  customMessage,
  onMessageChange,
  onSelectState,
  onSimulateReminder,
  onReset,
  chatOpen,
  onToggleChat,
}) => {
  const meta = AIRA_STATE_META[currentState];

  return (
    <section className="w-full max-w-2xl rounded-3xl border border-pink-100 bg-white/85 p-6 shadow-[0_18px_50px_-24px_rgba(190,24,93,0.18)] backdrop-blur-md">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-pink-500">
            Interactive State Harness
          </p>
          <h2 className="mt-1 text-lg font-semibold text-slate-800">
            Test Aira&apos;s States &amp; Overlay
          </h2>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${meta.badge}`}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-current" />
          {meta.label}
        </span>
      </div>

      <p className="mt-2 text-sm text-slate-600">{meta.description}</p>

      {/* Primary state trigger buttons */}
      <div className="mt-5 flex flex-wrap gap-2">
        {STATE_BUTTONS.map(({ state, label, icon: Icon }) => {
          const active = currentState === state;
          return (
            <button
              key={state}
              type="button"
              onClick={() => onSelectState(state)}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition active:scale-[0.98] ${
                active
                  ? 'border-pink-400 bg-gradient-to-r from-pink-500 to-rose-400 text-white shadow-sm shadow-pink-200'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-pink-200 hover:bg-pink-50/70 hover:text-pink-700'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <code>{label}</code>
            </button>
          );
        })}
      </div>

      {/* Speech message input */}
      <div className="mt-5">
        <label
          htmlFor="aira-message-input"
          className="mb-1.5 block text-xs font-medium text-slate-500"
        >
          Speech / Reminder message
        </label>
        <input
          id="aira-message-input"
          type="text"
          value={customMessage}
          onChange={(e) => onMessageChange(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2 text-sm text-slate-800 transition focus:border-pink-300 focus:bg-white focus:outline-none"
        />
      </div>

      {/* Reminder simulation & utility actions */}
      <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-5">
        <button
          type="button"
          onClick={onSimulateReminder}
          disabled={reminderActive}
          className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-500 via-pink-500 to-rose-400 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-pink-200/80 transition hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <BellRing className="h-4 w-4" />
          {reminderActive ? 'Simulating 5 PM Reminder…' : 'Simulate 5 PM Reminder'}
        </button>

        <button
          type="button"
          onClick={onToggleChat}
          className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-pink-200 bg-pink-50/80 px-3.5 py-2.5 text-sm font-medium text-pink-700 transition hover:bg-pink-100"
        >
          <MessageCircle className="h-4 w-4" />
          {chatOpen ? 'Close Chat' : 'Toggle Chat'}
        </button>

        <button
          type="button"
          onClick={onReset}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-800"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
      </div>
    </section>
  );
};

export default AiraDemoControls;
