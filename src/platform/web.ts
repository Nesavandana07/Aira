import type { LocalNotificationPayload, PlatformAdapter } from './types';

/**
 * Encrypted browser storage wrapper backed by WebCrypto AES-GCM + IndexedDB.
 * Avoids storing auth/refresh tokens in plain localStorage during web dev previews.
 */
const DB_NAME = 'aira_secure_vault_v1';
const KEY_STORE = 'keys';
const SECRET_STORE = 'secrets';

function openVault(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(KEY_STORE)) db.createObjectStore(KEY_STORE);
      if (!db.objectStoreNames.contains(SECRET_STORE)) db.createObjectStore(SECRET_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getOrCreateCryptoKey(db: IDBDatabase): Promise<CryptoKey> {
  const existing = await new Promise<CryptoKey | undefined>((resolve, reject) => {
    const tx = db.transaction(KEY_STORE, 'readonly');
    const req = tx.objectStore(KEY_STORE).get('master');
    req.onsuccess = () => resolve(req.result as CryptoKey | undefined);
    req.onerror = () => reject(req.error);
  });
  if (existing) return existing;

  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(KEY_STORE, 'readwrite');
    const req = tx.objectStore(KEY_STORE).put(key, 'master');
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
  return key;
}

export const webAdapter: PlatformAdapter = {
  kind: 'web',
  label: 'Web Preview (Browser / Encrypted Vault)',
  capabilities: {
    overlayClickThrough: false,
    globalHotkey: false,
    systemTray: false,
    localNotifications: typeof Notification !== 'undefined',
    allowlistedLauncher: true,
    secureOsStorage: false,
  },

  async setClickThrough() {
    // Web uses CSS pointer-events: none on empty overlay regions.
  },

  async sendNotification(payload: LocalNotificationPayload) {
    if (typeof Notification === 'undefined') return false;
    if (Notification.permission === 'granted') {
      new Notification(payload.title, { body: payload.body });
      return true;
    }
    return false;
  },

  onSummon(handler) {
    const listener = (e: KeyboardEvent) => {
      if (e.altKey && e.code === 'Space') {
        e.preventDefault();
        handler('hotkey');
      }
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  },

  async saveSecureSecret(key: string, value: string) {
    const db = await openVault();
    const cryptoKey = await getOrCreateCryptoKey(db);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(value);
    const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cryptoKey, encoded);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SECRET_STORE, 'readwrite');
      const req = tx.objectStore(SECRET_STORE).put({ iv, cipher }, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  },

  async readSecureSecret(key: string) {
    try {
      const db = await openVault();
      const record = await new Promise<{ iv: Uint8Array; cipher: ArrayBuffer } | undefined>(
        (resolve, reject) => {
          const tx = db.transaction(SECRET_STORE, 'readonly');
          const req = tx.objectStore(SECRET_STORE).get(key);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        }
      );
      if (!record) return null;
      const cryptoKey = await getOrCreateCryptoKey(db);
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: new Uint8Array(record.iv) },
        cryptoKey,
        record.cipher
      );
      return new TextDecoder().decode(plain);
    } catch {
      return null;
    }
  },

  async deleteSecureSecret(key: string) {
    const db = await openVault();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SECRET_STORE, 'readwrite');
      const req = tx.objectStore(SECRET_STORE).delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  },

  async launchAllowlisted(kind: 'url' | 'app', value: string) {
    if (kind === 'url') {
      window.open(value, '_blank', 'noopener,noreferrer');
      return { ok: true, message: `Opened ${value}` };
    }
    return {
      ok: false,
      message: `Desktop app "${value}" can only be launched inside the Windows Tauri shell.`,
    };
  },
};
