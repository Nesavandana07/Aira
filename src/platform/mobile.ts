import type { LocalNotificationPayload, PlatformAdapter } from './types';

type TauriInvoke = <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

function getTauriInvoke(): TauriInvoke | null {
  const win = window as unknown as {
    __TAURI_INTERNALS__?: { invoke?: TauriInvoke };
  };
  return win.__TAURI_INTERNALS__?.invoke ?? null;
}

const memoryPrefs = new Map<string, string>();

/**
 * Android Mobile Companion adapter.
 * Intentionally avoids fighting Android restrictions to float over arbitrary third-party apps;
 * relies on local/push notifications and deep-link summons instead.
 */
export const mobileAdapter: PlatformAdapter = {
  kind: 'android-mobile',
  label: 'Android Companion (Tauri v2 Mobile)',
  capabilities: {
    overlayClickThrough: false,
    globalHotkey: false,
    systemTray: false,
    localNotifications: true,
    allowlistedLauncher: true,
    secureOsStorage: true,
  },

  async setClickThrough() {
    // No-op on Android: full-screen companion app instead of third-party overlay.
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
        return false;
      }
    }
    return false;
  },

  onSummon(handler) {
    const listener = (e: Event) => {
      const detail = (e as CustomEvent<{ taskId?: string }>).detail;
      handler('notification', detail?.taskId);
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
        // fall through to memory only
      }
    }
    memoryPrefs.set(key, value);
  },

  async readSecureSecret(key: string) {
    const invoke = getTauriInvoke();
    if (invoke) {
      try {
        return (await invoke<string | null>('secure_store_get', { key })) ?? null;
      } catch {
        return memoryPrefs.get(key) ?? null;
      }
    }
    return memoryPrefs.get(key) ?? null;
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
    memoryPrefs.delete(key);
  },

  async launchAllowlisted(kind: 'url' | 'app', value: string) {
    if (kind === 'url') {
      window.open(value, '_blank', 'noopener,noreferrer');
      return { ok: true, message: `Opened link: ${value}` };
    }
    return {
      ok: false,
      message: 'Desktop executable launching is disabled on Android.',
    };
  },
};
