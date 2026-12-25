import type { AppSettings } from '../../types';

const SETTINGS_KEY = 'directdrop.settings.v1';
const DEVICE_LABEL_KEY = 'directdrop.device_label.v1';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  defaultMode: 'remote',
  chunkSizeBytes: 65536,
  autoVerifyChecksum: true,
  requireManualAccept: true,
  requireSasVerification: false,
  transferNotifications: true,
  autoClearStagedAfterSend: false,
  privacyModeHideCodeByDefault: false,
};

export function loadStoredSettings(): AppSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_SETTINGS };
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const chunkSizeBytes =
      parsed.chunkSizeBytes === 65536 ||
      parsed.chunkSizeBytes === 262144 ||
      parsed.chunkSizeBytes === 524288
        ? parsed.chunkSizeBytes
        : DEFAULT_SETTINGS.chunkSizeBytes;
    const theme =
      parsed.theme === 'dark' || parsed.theme === 'light' || parsed.theme === 'system'
        ? parsed.theme
        : DEFAULT_SETTINGS.theme;
    const defaultMode =
      parsed.defaultMode === 'local_wifi' ||
      parsed.defaultMode === 'mobile_hotspot' ||
      parsed.defaultMode === 'remote'
        ? parsed.defaultMode
        : DEFAULT_SETTINGS.defaultMode;

    return {
      theme,
      defaultMode,
      chunkSizeBytes,
      autoVerifyChecksum: Boolean(parsed.autoVerifyChecksum ?? DEFAULT_SETTINGS.autoVerifyChecksum),
      requireManualAccept: Boolean(parsed.requireManualAccept ?? DEFAULT_SETTINGS.requireManualAccept),
      requireSasVerification: Boolean(parsed.requireSasVerification ?? DEFAULT_SETTINGS.requireSasVerification),
      transferNotifications: Boolean(parsed.transferNotifications ?? DEFAULT_SETTINGS.transferNotifications),
      autoClearStagedAfterSend: Boolean(parsed.autoClearStagedAfterSend ?? DEFAULT_SETTINGS.autoClearStagedAfterSend),
      privacyModeHideCodeByDefault: Boolean(
        parsed.privacyModeHideCodeByDefault ?? DEFAULT_SETTINGS.privacyModeHideCodeByDefault
      ),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveStoredSettings(settings: AppSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

function inferDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'DirectDrop Device';
  const ua = navigator.userAgent;
  let os = 'Device';
  if (/Mac OS X|Macintosh/i.test(ua)) os = 'Mac';
  else if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows PC';
  else if (/Linux/i.test(ua)) os = 'Linux PC';

  let browser = '';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  return browser ? `${os} · ${browser}` : os;
}

export function getOrCreateLocalDeviceLabel(): string {
  if (typeof window === 'undefined') return 'DirectDrop Device';
  try {
    const existing = window.localStorage.getItem(DEVICE_LABEL_KEY);
    if (existing && existing.trim().length > 0) return existing.trim();
    const generated = inferDeviceLabel();
    window.localStorage.setItem(DEVICE_LABEL_KEY, generated);
    return generated;
  } catch {
    return inferDeviceLabel();
  }
}

export function saveLocalDeviceLabel(label: string): string {
  const cleaned = label.trim().slice(0, 48) || inferDeviceLabel();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DEVICE_LABEL_KEY, cleaned);
    } catch {
      // Ignore storage quota errors
    }
  }
  return cleaned;
}
