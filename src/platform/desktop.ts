import type { LocalNotificationPayload, PlatformAdapter } from './types';

type TauriInvoke = <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

function getTauriInvoke(): TauriInvoke | null {
  const win = window as unknown as {
    __TAURI_INTERNALS__?: { invoke?: TauriInvoke };
    __TAURI__?: { core?: { invoke?: TauriInvoke } };
  };
  return win.__TAURI_INTERNALS__?.invoke ?? win.__TAURI__?.core?.invoke ?? null;
}

const memoryFallback = new Map<string, string>();

export const desktopAdapter: PlatformAdapter = {
  kind: 'windows-desktop',
  label: 'Windows Desktop Overlay (Tauri v2)',
  capabilities: {
    overlayClickThrough: true,
    globalHotkey: true,
    systemTray: true,
    localNotifications: true,
    allowlistedLauncher: true,
    secureOsStorage: true,
  },

  async setClickThrough(enabled: boolean) {
    const invoke = getTauriInvoke();
    if (!invoke) return;
    try {
      await invoke('set_ignore_cursor_events', { ignore: enabled });
    } catch {
      // Safe no-op outside a full desktop overlay build
    }
  },

  async sendNotification(payload: LocalNotificationPayload) {
    const invoke = getTauriInvoke();
    if (invoke) {
      try {
        await invoke('show_aira_notification', {
          title: payload.title,
          body: payload.body,
          taskId: payload.taskId ?? null,
        });
        return true;
      } catch {
        // Fall through to Web Notification
      }
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(payload.title, { body: payload.body });
      return true;
    }
    return false;
  },

  onSummon(handler) {
    const listener = (e: Event) => {
      const detail = (e as CustomEvent<{ reason: 'hotkey' | 'notification' | 'tray'; taskId?: string }>).detail;
      handler(detail?.reason ?? 'hotkey', detail?.taskId);
    };
    window.addEventListener('aira:summon', listener);
    return () => window.removeEventListener('aira:summon', listener);
  },

  async saveSecureSecret(key: string, value: string) {
    const invoke = getTauriInvoke();
    if (invoke) {
      try {
        await invoke('secure_store_set', { key, value });
        return;
      } catch {
        // Fallback to in-memory only (never plain localStorage)
      }
    }
    memoryFallback.set(key, value);
  },

  async readSecureSecret(key: string) {
    const invoke = getTauriInvoke();
    if (invoke) {
      try {
        const res = await invoke<string | null>('secure_store_get', { key });
        return res ?? null;
      } catch {
        return memoryFallback.get(key) ?? null;
      }
    }
    return memoryFallback.get(key) ?? null;
  },

  async deleteSecureSecret(key: string) {
    const invoke = getTauriInvoke();
    if (invoke) {
      try {
        await invoke('secure_store_delete', { key });
      } catch {
        // ignore
      }
    }
    memoryFallback.delete(key);
  },

  async launchAllowlisted(kind: 'url' | 'app', value: string) {
    const invoke = getTauriInvoke();
    if (invoke) {
      try {
        await invoke('launch_allowlisted_target', { kind, value });
        return { ok: true, message: `Launched approved ${kind}: ${value}` };
      } catch (err) {
        return { ok: false, message: String(err) };
      }
    }
    if (kind === 'url') {
      window.open(value, '_blank', 'noopener,noreferrer');
      return { ok: true, message: `Opened ${value}` };
    }
    return {
      ok: false,
      message: `Launching "${value}" requires the Tauri Windows desktop host.`,
    };
  },
};
