export type TaskStatus = 'pending' | 'completed' | 'missed';
export type TaskPriority = 'low' | 'normal' | 'high';
export type TaskSource = 'form' | 'nl' | 'sync';

export interface Task {
  id: string;
  userId: string;
  title: string;
  notes: string;
  dueAt: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  reminderSent: boolean;
  source: TaskSource;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  /** Local-only flag for offline changes awaiting FastAPI sync */
  dirty?: boolean;
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
}

export interface AuthSession {
  accessToken: string;
  expiresAt: string;
  user: AuthUser;
  mode: 'remote' | 'guest';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'aira';
  text: string;
  timestamp: string;
}

export interface AllowlistedTarget {
  id: string;
  label: string;
  kind: 'url' | 'app';
  value: string;
  approved: boolean;
}

export interface AppSettings {
  muted: boolean;
  volume: number; // 0..1
  ttsEnabled: boolean;
  pushToTalkConsent: boolean; // ALWAYS off by default until user opts in
  wakeWordEnabled: boolean; // ALWAYS off by default until user opts in
  replayIntroOnLaunch: boolean; // Dark splash flight on app open
  globalHotkey: string;
  apiBaseUrl: string;
  allowlist: AllowlistedTarget[];
}

export const DEFAULT_SETTINGS: AppSettings = {
  muted: false,
  volume: 0.55,
  ttsEnabled: true,
  pushToTalkConsent: false,
  wakeWordEnabled: false,
  replayIntroOnLaunch: true,
  globalHotkey: import.meta.env.VITE_AIRA_GLOBAL_HOTKEY || 'Alt+Space',
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000',
  allowlist: [
    {
      id: 'docs',
      label: 'Open Project Docs',
      kind: 'url',
      value: 'https://v2.tauri.app',
      approved: true,
    },
    {
      id: 'calendar',
      label: 'Open Web Calendar',
      kind: 'url',
      value: 'https://calendar.google.com',
      approved: false,
    },
    {
      id: 'notepad',
      label: 'Windows Notepad',
      kind: 'app',
      value: 'notepad.exe',
      approved: false,
    },
  ],
};
