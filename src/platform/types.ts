export type PlatformKind = 'windows-desktop' | 'android-mobile' | 'web';

export interface PlatformCapabilities {
  overlayClickThrough: boolean;
  globalHotkey: boolean;
  systemTray: boolean;
  localNotifications: boolean;
  allowlistedLauncher: boolean;
  secureOsStorage: boolean;
}

export interface LocalNotificationPayload {
  id: string;
  title: string;
  body: string;
  taskId?: string;
}

export interface PlatformAdapter {
  readonly kind: PlatformKind;
  readonly label: string;
  readonly capabilities: PlatformCapabilities;
  /** Toggle desktop overlay click-through pass-through outside interactive hitboxes. */
  setClickThrough(enabled: boolean): Promise<void>;
  /** Trigger a local notification (Android / Desktop / Web Notification fallback). */
  sendNotification(payload: LocalNotificationPayload): Promise<boolean>;
  /** Register a listener invoked when a notification or global hotkey opens Aira. */
  onSummon(handler: (reason: 'hotkey' | 'notification' | 'tray', taskId?: string) => void): () => void;
  /** Securely persist auth token payload (OS credential store / encrypted IndexedDB). */
  saveSecureSecret(key: string, value: string): Promise<void>;
  /** Retrieve securely persisted auth token payload. */
  readSecureSecret(key: string): Promise<string | null>;
  /** Delete securely persisted auth token payload. */
  deleteSecureSecret(key: string): Promise<void>;
  /** Open an explicitly user-approved app or URL target. */
  launchAllowlisted(kind: 'url' | 'app', value: string): Promise<{ ok: boolean; message: string }>;
}
