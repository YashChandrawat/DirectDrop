export interface ParsedPairingPayload {
  pairingCode: string;
  sessionId?: string;
}

/**
 * Builds a clickable URL suitable for QR codes and 1-tap invite links so
 * scanning with any phone camera (iOS Camera / Android Camera) opens
 * DirectDrop and automatically joins the session.
 */
export function buildPairingUrl(pairingCode: string, sessionId: string, origin?: string): string {
  const baseOrigin =
    origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  const params = new URLSearchParams({
    pair: pairingCode,
    sid: sessionId,
  });
  return `${baseOrigin}/?${params.toString()}`;
}

/**
 * Parses a QR scan payload or pasted invite string into a 6-digit pairing code
 * and optional sessionId. Supports:
 * - DirectDrop pairing URLs (https://host/?pair=123456&sid=...)
 * - Legacy DirectDrop JSON payloads ({ app: 'directdrop', pairingCode, sessionId })
 * - Plain 6-digit codes (e.g. "123456" or "123 456")
 */
export function parsePairingPayload(raw: string): ParsedPairingPayload | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 1. Direct URL (absolute or relative query string)
  try {
    if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/?')) {
      const url = new URL(trimmed, 'https://directdrop.local');
      const pairParam = (url.searchParams.get('pair') ?? '').replace(/\D/g, '');
      const sidParam = url.searchParams.get('sid')?.trim() || undefined;
      if (/^\d{6}$/.test(pairParam)) {
        return { pairingCode: pairParam, sessionId: sidParam };
      }
    }
  } catch {
    // Fall through to JSON / plain code checks
  }

  // 2. Legacy JSON QR format
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        app?: string;
        pairingCode?: string;
        sessionId?: string;
      };
      const code = typeof parsed.pairingCode === 'string' ? parsed.pairingCode.replace(/\D/g, '') : '';
      if (/^\d{6}$/.test(code)) {
        return {
          pairingCode: code,
          sessionId: typeof parsed.sessionId === 'string' && parsed.sessionId.trim().length > 0
            ? parsed.sessionId.trim()
            : undefined,
        };
      }
    } catch {
      // Fall through
    }
  }

  // 3. Plain 6-digit numeric code (allowing spaces/dashes)
  const digits = trimmed.replace(/\D/g, '');
  if (/^\d{6}$/.test(digits)) {
    return { pairingCode: digits };
  }

  return null;
}

/**
 * Reads ?pair=...&sid=... from the current browser URL once on startup and
 * strips them from the address bar so refreshing does not retry a single-use code.
 */
export function consumePairingParamsFromUrl(): ParsedPairingPayload | null {
  if (typeof window === 'undefined') return null;
  const url = new URL(window.location.href);
  const rawPair = url.searchParams.get('pair');
  if (!rawPair) return null;

  const pairingCode = rawPair.replace(/\D/g, '').slice(0, 6);
  const sessionId = url.searchParams.get('sid')?.trim() || undefined;

  url.searchParams.delete('pair');
  url.searchParams.delete('sid');
  const nextSearch = url.searchParams.toString();
  const cleanUrl = `${url.pathname}${nextSearch ? `?${nextSearch}` : ''}${url.hash}`;
  window.history.replaceState({}, document.title, cleanUrl);

  if (pairingCode.length !== 6) return null;
  return { pairingCode, sessionId };
}
