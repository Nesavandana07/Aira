import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckSquare,
  LogOut,
  MessageSquareHeart,
  Mic,
  Settings,
  User,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { AiraCharacter } from './components/AiraCharacter';
import { AssistantChatView } from './components/AssistantChatView';
import { AuthScreen } from './components/AuthScreen';
import { DarkSplashFlight } from './components/DarkSplashFlight';
import { SettingsDrawer } from './components/SettingsDrawer';
import { TalkWithAiraModal } from './components/TalkWithAiraModal';
import { TaskWorkspace } from './components/TaskWorkspace';
import { platform } from './platform';
import { apiClient, type HealthInfo } from './services/api';
import { playFairyChime, speakText, stopSpeaking } from './services/audio';
import {
  deleteLocalTask,
  loadLocalTasks,
  replaceAllLocalTasks,
  saveLocalTask,
} from './services/db';
import { parseTaskLocally } from './services/nlpLocal';
import type {
  AiraAction,
  AiraEmotion,
  AiraGesture,
  AiraState,
} from './types/aira';
import {
  DEFAULT_SETTINGS,
  type AllowlistedTarget,
  type AppSettings,
  type AuthSession,
  type ChatMessage,
  type Task,
  type TaskPriority,
  type TaskStatus,
} from './types/app';

const SESSION_SECRET_KEY = 'aira_auth_session_v1';
type MainTab = 'chat' | 'tasks';

function createSampleTasks(userId: string): Task[] {
  const now = Date.now();
  const fivePm = new Date();
  fivePm.setHours(17, 0, 0, 0);
  if (fivePm.getTime() < now) fivePm.setDate(fivePm.getDate() + 1);
  return [
    {
      id: `sample-5pm-${userId}`,
      userId,
      title: 'Review sprint notes & wrap up today',
      notes: 'Scheduled 5:00 PM check-in',
      dueAt: fivePm.toISOString(),
      status: 'pending',
      priority: 'high',
      reminderSent: false,
      source: 'form',
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
      completedAt: null,
    },
    {
      id: `sample-done-${userId}`,
      userId,
      title: 'Morning hydration & desk stretch',
      notes: 'Already completed!',
      dueAt: new Date(now - 3_600_000).toISOString(),
      status: 'completed',
      priority: 'low',
      reminderSent: true,
      source: 'form',
      createdAt: new Date(now - 7_200_000).toISOString(),
      updatedAt: new Date(now - 3_000_000).toISOString(),
      completedAt: new Date(now - 3_000_000).toISOString(),
    },
  ];
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [backendHealth, setBackendHealth] = useState<HealthInfo | null>(null);
  const backendOnline = Boolean(backendHealth?.ok);

  const [session, setSession] = useState<AuthSession | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [mainTab, setMainTab] = useState<MainTab>('chat');
  const [activeTaskTab, setActiveTaskTab] = useState<TaskStatus>('pending');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  const [showSplash, setShowSplash] = useState(false);
  const [talkOpen, setTalkOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const [airaState, setAiraState] = useState<AiraState>('idle');
  const [emotion, setEmotion] = useState<AiraEmotion>('happy');
  const [gesture, setGesture] = useState<AiraGesture>('idle_float');
  const [audioAmplitude, setAudioAmplitude] = useState(0);
  const [bubbleTitle, setBubbleTitle] = useState('Aira');
  const [bubbleMessage, setBubbleMessage] = useState('');
  const [activeReminderTask, setActiveReminderTask] = useState<Task | null>(null);
  const [sparkleBurstKey, setSparkleBurstKey] = useState(0);

  const [thinking, setThinking] = useState(false);
  const [lastAiReply, setLastAiReply] = useState('');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: 'init-1',
      role: 'aira',
      text: "Hi! I'm Aira, your AI fairy companion. Ask me anything — study help, brainstorming, writing — or say \"Remind me to...\" and I'll add it right to your Tasks.",
      timestamp: new Date().toISOString(),
    },
  ]);

  const timersRef = useRef<number[]>([]);
  const profileRef = useRef<HTMLDivElement>(null);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);
  useEffect(() => clearTimers, [clearTimers]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, []);

  // Boot: probe FastAPI health + restore encrypted session (auto-login)
  useEffect(() => {
    let mounted = true;
    (async () => {
      const info = await apiClient.healthInfo();
      if (!mounted) return;
      setBackendHealth(info);

      const raw = await platform.readSecureSecret(SESSION_SECRET_KEY);
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as AuthSession;
          if (parsed.mode === 'guest') {
            setSession(parsed);
          } else if (info?.ok) {
            const me = await apiClient.getMe(parsed.accessToken);
            setSession({ ...parsed, user: me });
          } else {
            setSession(parsed);
          }
        } catch {
          await platform.deleteSecureSecret(SESSION_SECRET_KEY);
        }
      }
      if (mounted) setBooting(false);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Load tasks
  useEffect(() => {
    if (!session) return;
    let active = true;
    (async () => {
      let loaded: Task[] = [];
      if (session.mode === 'remote' && backendOnline) {
        try {
          const res = await apiClient.listTasks(session.accessToken);
          loaded = res.tasks;
          await replaceAllLocalTasks(loaded);
        } catch {
          loaded = await loadLocalTasks();
        }
      } else {
        loaded = await loadLocalTasks();
      }
      if (!active) return;
      if (loaded.length === 0) {
        const seeded = createSampleTasks(session.user.id);
        await replaceAllLocalTasks(seeded);
        loaded = seeded;
      }
      setTasks(loaded);
    })();
    return () => {
      active = false;
    };
  }, [session, backendOnline]);

  // Rollover past-due pending tasks
  const rolloverLocalMissed = useCallback(async () => {
    const now = Date.now();
    let changed = 0;
    setTasks((prev) => {
      const next = prev.map((t) => {
        if (t.status === 'pending' && t.dueAt && new Date(t.dueAt).getTime() < now) {
          changed += 1;
          const updated: Task = {
            ...t,
            status: 'missed',
            updatedAt: new Date(now).toISOString(),
          };
          void saveLocalTask(updated);
          return updated;
        }
        return t;
      });
      return changed > 0 ? next : prev;
    });
    if (session?.mode === 'remote' && backendOnline) {
      try {
        await apiClient.rolloverMissed(session.accessToken);
        const list = await apiClient.listTasks(session.accessToken);
        setTasks(list.tasks);
        await replaceAllLocalTasks(list.tasks);
      } catch {
        // keep local result
      }
    }
  }, [session, backendOnline]);

  useEffect(() => {
    if (!session) return;
    const id = window.setInterval(() => {
      void rolloverLocalMissed();
    }, 30_000);
    return () => window.clearInterval(id);
  }, [session, rolloverLocalMissed]);

  // Show Dark Splash Flight once after session restore / login
  const splashShownRef = useRef<string | null>(null);
  useEffect(() => {
    if (session && splashShownRef.current !== session.user.id) {
      splashShownRef.current = session.user.id;
      if (settings.replayIntroOnLaunch) {
        setShowSplash(true);
      }
    }
  }, [session, settings.replayIntroOnLaunch]);

  const triggerReminderFlight = useCallback(
    (task: Task) => {
      clearTimers();
      setSettingsOpen(false);
      setProfileOpen(false);
      setActiveReminderTask(task);
      setEmotion('alert');
      setGesture('idle_float');
      setBubbleTitle('Reminder Due');
      const speech = `Time for: ${task.title}.`;
      setBubbleMessage(speech);
      setSparkleBurstKey((k) => k + 1);
      playFairyChime('reminder', settings);
      void platform.sendNotification({
        id: task.id,
        title: 'Aira Reminder',
        body: task.title,
        taskId: task.id,
      });
      // Sequence: flying_in -> speaking -> guiding -> pointing
      setAiraState('flying_in');

      const t1 = window.setTimeout(() => {
        setAiraState('speaking');
        speakText(speech, settings);
      }, 1450);
      const t2 = window.setTimeout(() => {
        setEmotion('encouraging');
        setAiraState('guiding');
      }, 3150);
      const t3 = window.setTimeout(() => {
        setGesture('point');
        setAiraState('pointing');
      }, 4300);
      timersRef.current = [t1, t2, t3];
    },
    [clearTimers, settings]
  );

  // Welcome flight sequence after splash dissolves: flying_in -> speaking -> guiding -> pointing -> idle
  const triggerWelcomeSequence = useCallback(
    (messageText: string) => {
      clearTimers();
      setActiveReminderTask(null);
      setEmotion('happy');
      setGesture('wave');
      setBubbleTitle('Welcome back');
      setBubbleMessage(messageText);
      setAiraState('flying_in');

      const t1 = window.setTimeout(() => {
        setAiraState('speaking');
      }, 1450);
      const t2 = window.setTimeout(() => {
        setGesture('idle_float');
        setAiraState('guiding');
      }, 3050);
      const t3 = window.setTimeout(() => {
        setGesture('point');
        setAiraState('pointing');
      }, 4200);
      const t4 = window.setTimeout(() => {
        setGesture('idle_float');
        setAiraState('returning');
      }, 5900);
      timersRef.current = [t1, t2, t3, t4];
    },
    [clearTimers]
  );

  // Task CRUD
  const handleCreateForm = async (draft: {
    title: string;
    notes: string;
    dueAt: string | null;
    priority: TaskPriority;
  }) => {
    if (!session) return;
    if (session.mode === 'remote' && backendOnline) {
      try {
        const { task } = await apiClient.createTask(session.accessToken, draft);
        setTasks((prev) => [task, ...prev]);
        await saveLocalTask(task);
        return;
      } catch {
        // fallback locally
      }
    }
    const now = new Date().toISOString();
    const task: Task = {
      id: `local-${crypto.randomUUID()}`,
      userId: session.user.id,
      title: draft.title,
      notes: draft.notes,
      dueAt: draft.dueAt,
      status: 'pending',
      priority: draft.priority,
      reminderSent: false,
      source: 'form',
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      dirty: true,
    };
    setTasks((prev) => [task, ...prev]);
    await saveLocalTask(task);
  };

  const handleCreateNatural = async (text: string): Promise<Task | null> => {
    if (!session) return null;
    if (session.mode === 'remote' && backendOnline) {
      try {
        const { task } = await apiClient.createTaskNatural(session.accessToken, text);
        setTasks((prev) => [task, ...prev]);
        await saveLocalTask(task);
        return task;
      } catch {
        // fallback locally
      }
    }
    const parsed = parseTaskLocally(text);
    const now = new Date().toISOString();
    const task: Task = {
      id: `local-${crypto.randomUUID()}`,
      userId: session.user.id,
      title: parsed.title,
      notes: parsed.notes,
      dueAt: parsed.dueAt,
      status: 'pending',
      priority: parsed.priority,
      reminderSent: false,
      source: 'nl',
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      dirty: true,
    };
    setTasks((prev) => [task, ...prev]);
    await saveLocalTask(task);
    return task;
  };

  const handleComplete = async (task: Task) => {
    const now = new Date().toISOString();
    const optimistic: Task = { ...task, status: 'completed', completedAt: now, updatedAt: now };
    setTasks((prev) => prev.map((t) => (t.id === task.id ? optimistic : t)));
    await saveLocalTask(optimistic);

    setEmotion('happy');
    setGesture('celebrate');
    setSparkleBurstKey((k) => k + 1);
    playFairyChime('complete', settings);
    window.setTimeout(() => setGesture('idle_float'), 2200);

    if (
      session?.mode === 'remote' &&
      backendOnline &&
      !task.id.startsWith('local-') &&
      !task.id.startsWith('sample-')
    ) {
      try {
        const { task: remote } = await apiClient.completeTask(session.accessToken, task.id);
        setTasks((prev) => prev.map((t) => (t.id === task.id ? remote : t)));
        await saveLocalTask(remote);
      } catch {
        // keep optimistic
      }
    }
  };

  const handleSnooze = async (task: Task, minutes: number) => {
    const newDue = new Date(Date.now() + minutes * 60_000).toISOString();
    const optimistic: Task = {
      ...task,
      status: 'pending',
      dueAt: newDue,
      reminderSent: false,
      updatedAt: new Date().toISOString(),
    };
    setTasks((prev) => prev.map((t) => (t.id === task.id ? optimistic : t)));
    await saveLocalTask(optimistic);
    if (
      session?.mode === 'remote' &&
      backendOnline &&
      !task.id.startsWith('local-') &&
      !task.id.startsWith('sample-')
    ) {
      try {
        const { task: remote } = await apiClient.snoozeTask(session.accessToken, task.id, minutes);
        setTasks((prev) => prev.map((t) => (t.id === task.id ? remote : t)));
        await saveLocalTask(remote);
      } catch {
        // keep optimistic
      }
    }
  };

  const handleDelete = async (task: Task) => {
    setTasks((prev) => prev.filter((t) => t.id !== task.id));
    await deleteLocalTask(task.id);
    if (
      session?.mode === 'remote' &&
      backendOnline &&
      !task.id.startsWith('local-') &&
      !task.id.startsWith('sample-')
    ) {
      try {
        await apiClient.deleteTask(session.accessToken, task.id);
      } catch {
        // ignore
      }
    }
  };

  // Shared AI chat handler used by both Assistant Chat & Talk with Aira
  const handleChatSend = async (text: string) => {
    if (!session) return;
    clearTimers();
    setActiveReminderTask(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
      timestamp: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, userMsg]);
    setThinking(true);
    setEmotion('thinking');
    setGesture('idle_float');
    setAiraState('speaking');

    try {
      let reply = '';
      let nextEmotion: AiraEmotion = 'happy';
      let nextGesture: AiraGesture = 'nod';

      if (session.mode === 'remote' && backendOnline) {
        const history = chatMessages.slice(-8).map((m) => ({ role: m.role, text: m.text }));
        const res = await apiClient.chat(session.accessToken, text, history);
        reply = res.reply;
        if (res.emotion) nextEmotion = res.emotion;
        if (res.gesture) nextGesture = res.gesture;
        const created = res.created_task ?? res.task;
        if (created) {
          setTasks((prev) => [created, ...prev]);
          await saveLocalTask(created);
          setSparkleBurstKey((k) => k + 1);
          nextGesture = 'point';
          nextEmotion = 'encouraging';
        }
      } else if (/(remind me|add (a )?task|schedule|set (a )?reminder)/i.test(text)) {
        const created = await handleCreateNatural(text);
        reply = created
          ? `Added "${created.title}" to your Pending tasks${created.dueAt ? ` for ${new Date(created.dueAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}!`
          : 'Task saved to your list.';
        nextEmotion = 'encouraging';
        nextGesture = 'point';
        setSparkleBurstKey((k) => k + 1);
      } else if (/hello|hi|hey/i.test(text)) {
        reply = `Hey ${session.user.displayName}! What are we working on, learning, or planning today?`;
        nextEmotion = 'happy';
        nextGesture = 'wave';
      } else {
        reply =
          'Start the FastAPI backend with a valid GEMINI_API_KEY (or OPENAI_API_KEY / Ollama) in backend/.env for full AI answers — or ask me to schedule a task anytime!';
        nextEmotion = 'calm';
        nextGesture = 'nod';
      }

      const aiMsg: ChatMessage = {
        id: `a-${Date.now() + 1}`,
        role: 'aira',
        text: reply,
        timestamp: new Date().toISOString(),
      };
      setChatMessages((prev) => [...prev, aiMsg]);
      setLastAiReply(reply);
      setEmotion(nextEmotion);
      setGesture(nextGesture);
      setBubbleTitle('Aira');
      setBubbleMessage(reply.slice(0, 140) + (reply.length > 140 ? '…' : ''));
      speakText(reply, settings);
    } catch {
      const fallback = "I couldn't reach the backend right now. Please try again in a moment.";
      setChatMessages((prev) => [
        ...prev,
        { id: `e-${Date.now()}`, role: 'aira', text: fallback, timestamp: new Date().toISOString() },
      ]);
      setLastAiReply(fallback);
      setEmotion('alert');
      setGesture('nod');
    } finally {
      setThinking(false);
    }
  };

  // Auth
  const handleAuthenticated = async (newSession: AuthSession) => {
    await platform.saveSecureSecret(SESSION_SECRET_KEY, JSON.stringify(newSession));
    splashShownRef.current = null;
    setSession(newSession);
  };

  const handleSignOut = async () => {
    clearTimers();
    stopSpeaking();
    if (session?.mode === 'remote' && backendOnline) {
      await apiClient.logout(session.accessToken).catch(() => {});
    }
    await platform.deleteSecureSecret(SESSION_SECRET_KEY);
    splashShownRef.current = null;
    setSession(null);
    setSettingsOpen(false);
    setProfileOpen(false);
    setTalkOpen(false);
    setAiraState('idle');
  };

  const handleLaunchTarget = async (target: AllowlistedTarget) => {
    await platform.launchAllowlisted(target.kind, target.value);
  };

  if (booting) {
    return (
      <div className="aira-stage-bg flex min-h-screen items-center justify-center text-sm font-medium text-pink-600">
        Waking up Aira…
      </div>
    );
  }

  if (!session) {
    return <AuthScreen backendOnline={backendOnline} onAuthenticated={handleAuthenticated} />;
  }

  const pendingCount = tasks.filter((t) => t.status === 'pending').length;
  const completedCount = tasks.filter((t) => t.status === 'completed').length;
  const missedCount = tasks.filter((t) => t.status === 'missed').length;

  const splashGreeting = `Welcome back, ${session.user.displayName}! You have ${pendingCount} pending and ${missedCount} missed task${missedCount === 1 ? '' : 's'}.`;

  const reminderActions: AiraAction[] = activeReminderTask
    ? [
        {
          id: 'open',
          label: 'Open task',
          variant: 'primary',
          onClick: () => {
            setMainTab('tasks');
            setActiveTaskTab(activeReminderTask.status);
            setActiveReminderTask(null);
            setAiraState('returning');
          },
        },
        {
          id: 'later',
          label: 'Remind later',
          variant: 'secondary',
          onClick: () => {
            void handleSnooze(activeReminderTask, 15);
            setActiveReminderTask(null);
            setAiraState('returning');
          },
        },
        {
          id: 'done',
          label: 'Done',
          variant: 'ghost',
          onClick: () => {
            void handleComplete(activeReminderTask);
            setActiveReminderTask(null);
            setAiraState('returning');
          },
        },
      ]
    : [];

  return (
    <div className="aira-stage-bg relative min-h-screen w-full">
      {/* Dark Splash Flight */}
      <DarkSplashFlight
        visible={showSplash}
        greeting={splashGreeting}
        onStartAudio={() => playFairyChime('welcome', settings)}
        onComplete={() => {
          setShowSplash(false);
          triggerWelcomeSequence(splashGreeting);
        }}
      />

      {/* Clean Top Header Bar */}
      <header className="sticky top-0 z-40 border-b border-pink-100/80 bg-white/75 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Left: Aira avatar badge, app title, Online/Offline pill */}
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-2xl border border-pink-200/80 bg-gradient-to-br from-pink-100 via-fuchsia-50 to-violet-100 p-0.5 shadow-sm">
              <img src="/aira/idle.png" alt="Aira" className="h-full w-full object-contain" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-semibold tracking-tight text-slate-900">
                  Aira
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    backendOnline
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70'
                      : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200/70'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      backendOnline ? 'bg-emerald-500' : 'bg-amber-500'
                    }`}
                  />
                  {backendOnline ? 'Online' : 'Offline'}
                </span>
              </div>
              <p className="hidden text-[11px] text-slate-500 sm:block">
                AI Fairy Companion
              </p>
            </div>
          </div>

          {/* Center: Only Assistant Chat and Tasks */}
          <nav
            aria-label="Workspace navigation"
            className="flex items-center gap-1 rounded-full border border-pink-100 bg-pink-50/60 p-1"
          >
            <button
              type="button"
              onClick={() => setMainTab('chat')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                mainTab === 'chat'
                  ? 'bg-white text-pink-700 shadow-sm ring-1 ring-pink-200/70'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageSquareHeart className="h-3.5 w-3.5" />
              <span>Assistant Chat</span>
            </button>
            <button
              type="button"
              onClick={() => setMainTab('tasks')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                mainTab === 'tasks'
                  ? 'bg-white text-pink-700 shadow-sm ring-1 ring-pink-200/70'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CheckSquare className="h-3.5 w-3.5" />
              <span>Tasks</span>
              {pendingCount > 0 && (
                <span className="rounded-full bg-pink-100 px-1.5 py-0.5 text-[10px] font-bold text-pink-700">
                  {pendingCount}
                </span>
              )}
            </button>
          </nav>

          {/* Right: Talk with Aira + Settings + Profile avatar */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEmotion('happy');
                setGesture('wave');
                setTalkOpen(true);
              }}
              className="hidden cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-fuchsia-500 via-pink-500 to-rose-400 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm shadow-pink-200 transition hover:brightness-105 md:inline-flex"
            >
              <Mic className="h-3.5 w-3.5" />
              Talk with Aira
            </button>

            <button
              type="button"
              onClick={() => {
                setProfileOpen(false);
                setSettingsOpen((v) => !v);
              }}
              aria-label="Open settings"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-600 shadow-sm transition hover:border-pink-200 hover:bg-pink-50 hover:text-pink-600"
            >
              <Settings className="h-4 w-4" />
            </button>

            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(false);
                  setProfileOpen((v) => !v);
                }}
                aria-label="Open profile menu"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-gradient-to-br from-fuchsia-500 via-pink-500 to-rose-400 text-xs font-bold text-white shadow-sm ring-2 ring-white transition hover:brightness-105"
              >
                {session.user.displayName?.charAt(0).toUpperCase() || (
                  <User className="h-4 w-4" />
                )}
              </button>

              <AnimatePresence>
                {profileOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.96 }}
                    transition={{ duration: 0.16 }}
                    className="absolute right-0 mt-2 w-64 overflow-hidden rounded-2xl border border-pink-100 bg-white/98 p-3 shadow-[0_18px_42px_-16px_rgba(168,85,247,0.28)] backdrop-blur-md"
                  >
                    <div className="border-b border-slate-100 pb-2.5">
                      <p className="text-xs font-semibold text-slate-900">
                        {session.user.displayName}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        {session.user.email}
                      </p>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 py-3 text-center">
                      <div className="rounded-xl bg-pink-50/70 p-2">
                        <p className="text-sm font-bold text-pink-700">{pendingCount}</p>
                        <p className="text-[10px] text-slate-500">Pending</p>
                      </div>
                      <div className="rounded-xl bg-emerald-50/70 p-2">
                        <p className="text-sm font-bold text-emerald-700">{completedCount}</p>
                        <p className="text-[10px] text-slate-500">Done</p>
                      </div>
                      <div className="rounded-xl bg-rose-50/70 p-2">
                        <p className="text-sm font-bold text-rose-700">{missedCount}</p>
                        <p className="text-[10px] text-slate-500">Missed</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign Out
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-5xl px-4 py-6 pb-28 sm:px-6">
        <AnimatePresence mode="wait">
          {mainTab === 'chat' ? (
            <motion.div
              key="tab-chat"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              <AssistantChatView
                messages={chatMessages}
                thinking={thinking}
                ttsEnabled={settings.ttsEnabled}
                muted={settings.muted}
                micConsented={settings.pushToTalkConsent}
                userName={session.user.displayName}
                onSendMessage={handleChatSend}
                onToggleTts={() => setSettings((s) => ({ ...s, ttsEnabled: !s.ttsEnabled }))}
                onRequestMicConsent={() => setSettingsOpen(true)}
                onOpenTasks={() => setMainTab('tasks')}
                onOpenTalkMode={() => {
                  setEmotion('happy');
                  setGesture('wave');
                  setTalkOpen(true);
                }}
              />
            </motion.div>
          ) : (
            <motion.div
              key="tab-tasks"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              <TaskWorkspace
                tasks={tasks}
                activeTab={activeTaskTab}
                onTabChange={setActiveTaskTab}
                onCreateNatural={async (text) => {
                  await handleCreateNatural(text);
                }}
                onCreateForm={handleCreateForm}
                onComplete={handleComplete}
                onSnooze={handleSnooze}
                onDelete={handleDelete}
                onPreviewReminder={triggerReminderFlight}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Dedicated Talk with Aira Mode */}
      <TalkWithAiraModal
        open={talkOpen}
        emotion={emotion}
        gesture={gesture}
        thinking={thinking}
        lastReply={lastAiReply}
        micConsented={settings.pushToTalkConsent}
        ttsEnabled={settings.ttsEnabled}
        muted={settings.muted}
        sparkleBurstKey={sparkleBurstKey}
        onUserSpoke={handleChatSend}
        onListeningChange={(listening, amp) => {
          setAudioAmplitude(amp);
          if (listening) {
            setEmotion('encouraging');
            setGesture('listen_tilt');
          } else if (!thinking) {
            setGesture('idle_float');
          }
        }}
        onToggleTts={() => setSettings((s) => ({ ...s, ttsEnabled: !s.ttsEnabled }))}
        onRequestMicConsent={() => {
          setTalkOpen(false);
          setSettingsOpen(true);
        }}
        onClose={() => {
          stopSpeaking();
          setTalkOpen(false);
          setGesture('idle_float');
        }}
      />

      {/* Settings Drawer */}
      <SettingsDrawer
        open={settingsOpen}
        settings={settings}
        backendHealth={backendHealth}
        onChange={(patch) => setSettings((s) => ({ ...s, ...patch }))}
        onToggleAllowlist={(id) =>
          setSettings((s) => ({
            ...s,
            allowlist: s.allowlist.map((a) =>
              a.id === id ? { ...a, approved: !a.approved } : a
            ),
          }))
        }
        onLaunchTarget={handleLaunchTarget}
        onReplayIntro={() => {
          setSettingsOpen(false);
          setShowSplash(true);
        }}
        onClose={() => setSettingsOpen(false)}
      />

      {/* Floating 2D Aira Character Overlay */}
      {!showSplash && !talkOpen && (
        <AiraCharacter
          state={airaState}
          emotion={emotion}
          gesture={gesture}
          audioAmplitude={audioAmplitude}
          title={bubbleTitle}
          message={bubbleMessage}
          actions={reminderActions}
          pointOffset={{ x: -24, y: -12 }}
          sparkleBurstKey={sparkleBurstKey}
          disableInternalPopover
          onClick={() => setMainTab('chat')}
          onReturnComplete={() => {
            setAiraState((curr) => (curr === 'returning' ? 'idle' : curr));
            setGesture('idle_float');
          }}
        />
      )}
    </div>
  );
}
