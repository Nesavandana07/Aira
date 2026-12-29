import React, { useState } from 'react';
import {
  AlarmClock,
  AlertCircle,
  CheckCircle2,
  Clock,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { Task, TaskPriority, TaskStatus } from '../types/app';

interface TaskWorkspaceProps {
  tasks: Task[];
  activeTab: TaskStatus;
  onTabChange: (tab: TaskStatus) => void;
  onCreateNatural: (text: string) => Promise<void>;
  onCreateForm: (draft: {
    title: string;
    notes: string;
    dueAt: string | null;
    priority: TaskPriority;
  }) => Promise<void>;
  onComplete: (task: Task) => Promise<void>;
  onSnooze: (task: Task, minutes: number) => Promise<void>;
  onDelete: (task: Task) => Promise<void>;
  onPreviewReminder: (task: Task) => void;
}

const PRIORITY_BADGE: Record<TaskPriority, string> = {
  low: 'bg-slate-100 text-slate-600',
  normal: 'bg-pink-50 text-pink-700',
  high: 'bg-rose-100 text-rose-700',
};

function formatDue(iso: string | null): string {
  if (!iso) return 'No due time';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Invalid time';
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const TaskWorkspace: React.FC<TaskWorkspaceProps> = ({
  tasks,
  activeTab,
  onTabChange,
  onCreateNatural,
  onCreateForm,
  onComplete,
  onSnooze,
  onDelete,
  onPreviewReminder,
}) => {
  const [nlText, setNlText] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [dueLocal, setDueLocal] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('normal');
  const [busy, setBusy] = useState(false);

  const counts = {
    pending: tasks.filter((t) => t.status === 'pending').length,
    completed: tasks.filter((t) => t.status === 'completed').length,
    missed: tasks.filter((t) => t.status === 'missed').length,
  };

  const filtered = tasks.filter((t) => t.status === activeTab);

  const handleNlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nlText.trim()) return;
    setBusy(true);
    try {
      await onCreateNatural(nlText.trim());
      setNlText('');
    } finally {
      setBusy(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      await onCreateForm({
        title: title.trim(),
        notes: notes.trim(),
        dueAt: dueLocal ? new Date(dueLocal).toISOString() : null,
        priority,
      });
      setTitle('');
      setNotes('');
      setDueLocal('');
      setPriority('normal');
      setShowForm(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="w-full rounded-3xl border border-pink-100 bg-white/88 p-5 shadow-[0_18px_50px_-24px_rgba(190,24,93,0.18)] backdrop-blur-md">
      {/* Natural-language task bar */}
      <form onSubmit={handleNlSubmit} className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Sparkles className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-pink-400" />
          <input
            type="text"
            value={nlText}
            onChange={(e) => setNlText(e.target.value)}
            placeholder='Natural language: "Remind me to send sprint recap at 5 pm urgent"'
            className="w-full rounded-xl border border-pink-200/80 bg-pink-50/40 py-2.5 pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-pink-400 focus:bg-white focus:outline-none"
          />
        </div>
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={busy || !nlText.trim()}
            className="cursor-pointer whitespace-nowrap rounded-xl bg-gradient-to-r from-fuchsia-500 to-pink-500 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:brightness-105 disabled:opacity-50"
          >
            Add with Aira
          </button>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:border-pink-200 hover:bg-pink-50/50"
          >
            <Plus className="h-3.5 w-3.5" />
            Form
          </button>
        </div>
      </form>

      {/* Optional structured form */}
      {showForm && (
        <form
          onSubmit={handleFormSubmit}
          className="mt-3 grid gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:grid-cols-2"
        >
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Task title"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-pink-300 focus:outline-none sm:col-span-2"
          />
          <input
            type="datetime-local"
            value={dueLocal}
            onChange={(e) => setDueLocal(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-pink-300 focus:outline-none"
          />
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-pink-300 focus:outline-none"
          >
            <option value="low">Low priority</option>
            <option value="normal">Normal priority</option>
            <option value="high">High priority</option>
          </select>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional notes"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-pink-300 focus:outline-none sm:col-span-2"
          />
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="cursor-pointer rounded-xl px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-200/60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="cursor-pointer rounded-xl bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Save Task
            </button>
          </div>
        </form>
      )}

      {/* Three clear bucket tabs */}
      <div className="mt-5 flex flex-wrap gap-2 border-b border-slate-100 pb-3">
        {(
          [
            { key: 'pending', label: 'Pending / Upcoming', icon: Clock, count: counts.pending },
            { key: 'completed', label: 'Completed', icon: CheckCircle2, count: counts.completed },
            { key: 'missed', label: 'Missed', icon: AlertCircle, count: counts.missed },
          ] as const
        ).map(({ key, label, icon: Icon, count }) => {
          const active = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onTabChange(key)}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? key === 'missed'
                    ? 'border-rose-300 bg-rose-50 text-rose-700'
                    : key === 'completed'
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                      : 'border-pink-300 bg-pink-50 text-pink-700'
                  : 'border-transparent bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
              <span className="rounded-full bg-white/90 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Task list */}
      <div className="mt-4 space-y-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 py-8 text-center text-xs text-slate-500">
            No tasks in <strong>{activeTab}</strong> right now.
          </div>
        ) : (
          filtered.map((task) => (
            <article
              key={task.id}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 transition hover:border-pink-200 sm:flex-row sm:items-center"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h4
                    className={`text-sm font-semibold ${
                      task.status === 'completed'
                        ? 'text-slate-400 line-through'
                        : 'text-slate-800'
                    }`}
                  >
                    {task.title}
                  </h4>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${PRIORITY_BADGE[task.priority]}`}
                  >
                    {task.priority}
                  </span>
                  {task.source === 'nl' && (
                    <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-600">
                      NL
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {formatDue(task.dueAt)}
                  {task.notes ? ` · ${task.notes}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {task.status !== 'completed' && (
                  <>
                    <button
                      type="button"
                      onClick={() => onPreviewReminder(task)}
                      title="Summon Aira reminder"
                      className="cursor-pointer rounded-lg border border-pink-200 bg-pink-50 px-2.5 py-1.5 text-[11px] font-semibold text-pink-700 hover:bg-pink-100"
                    >
                      <AlarmClock className="mr-1 inline h-3 w-3" />
                      Remind
                    </button>
                    <button
                      type="button"
                      onClick={() => onSnooze(task, 15)}
                      className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      +15m
                    </button>
                    <button
                      type="button"
                      onClick={() => onComplete(task)}
                      className="cursor-pointer rounded-lg bg-emerald-500 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-600"
                    >
                      Done
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => onDelete(task)}
                  aria-label={`Delete ${task.title}`}
                  className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
};
