import { desktopAdapter } from './desktop';
import { mobileAdapter } from './mobile';
import { webAdapter } from './web';
import type { PlatformAdapter } from './types';

function detectPlatform(): PlatformAdapter {
  if (typeof window === 'undefined') return webAdapter;
  const ua = navigator.userAgent.toLowerCase();
  const hasTauri = '__TAURI_INTERNALS__' in window || '__TAURI__' in window;
  if (hasTauri && ua.includes('android')) return mobileAdapter;
  if (hasTauri) return desktopAdapter;
  return webAdapter;
}

export const platform: PlatformAdapter = detectPlatform();
export type { PlatformAdapter, PlatformCapabilities, PlatformKind } from './types';
