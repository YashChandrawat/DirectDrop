import type { ReceivedFileArtifact } from '../types';

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isClassicIos = /iPad|iPhone|iPod/i.test(ua);
  const isIpadOs = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return isClassicIos || isIpadOs;
}

export function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent || '');
}

export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return isIosDevice() || isAndroidDevice() || /webOS|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent || '');
}

export function isInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /\bwv\b|FBAN|FBAV|Instagram|Line\/|MicroMessenger|Twitter|Snapchat|Telegram|WhatsApp/i.test(ua);
}

export function sanitizeDownloadName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_').trim();
  return cleaned.length > 0 ? cleaned : 'directdrop-file';
}

function artifactToShareableFile(artifact: ReceivedFileArtifact): File | null {
  const safeName = sanitizeDownloadName(artifact.name);
  const mimeType = artifact.mimeType || 'application/octet-stream';
  if (artifact.file instanceof File && artifact.file.name === safeName) {
    return artifact.file;
  }
  if (artifact.file instanceof File) {
    return new File([artifact.file], safeName, { type: artifact.file.type || mimeType });
  }
  if (artifact.blob) {
    return new File([artifact.blob], safeName, { type: mimeType });
  }
  return null;
}

export function canShareArtifacts(artifacts: ReceivedFileArtifact[]): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  if (typeof navigator.canShare !== 'function') {
    return false;
  }
  const files: File[] = [];
  for (const item of artifacts) {
    const f = artifactToShareableFile(item);
    if (!f) return false;
    files.push(f);
  }
  if (files.length === 0) return false;
  try {
    return navigator.canShare({ files });
  } catch {
    return false;
  }
}

/**
 * Opens the native OS Share Sheet synchronously inside the tap gesture.
 * On iOS Safari, this lets users tap "Save to Files" -> "On My iPhone"
 * (bypassing Safari's iCloud Drive default) or "Save Image / Save Video".
 * On Android, users can save directly to Files, Gallery, Drive, or share to any app.
 */
export async function shareArtifactsToDevice(
  artifacts: ReceivedFileArtifact[]
): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (!canShareArtifacts(artifacts)) {
    return 'unsupported';
  }
  const files = artifacts
    .map(artifactToShareableFile)
    .filter((f): f is File => f !== null);

  try {
    await navigator.share({ files });
    return 'shared';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}

/**
 * Creates a reliable object URL preserving the real MIME type (Android Chrome
 * can fail or rename files to .bin when forced to application/octet-stream).
 */
export function saveArtifactToDownloads(artifact: ReceivedFileArtifact): boolean {
  const safeName = sanitizeDownloadName(artifact.name);
  let href = artifact.downloadUrl;
  let shouldRevoke = false;

  if (!href && artifact.blob) {
    href = URL.createObjectURL(artifact.blob);
    shouldRevoke = true;
  }
  if (!href) return false;

  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = safeName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();

  // Keep the anchor and object URL alive long enough for Android Chrome /
  // Samsung Internet / iOS Safari download managers to finish reading it.
  window.setTimeout(() => {
    try {
      document.body.removeChild(anchor);
    } catch {
      // Ignore if already removed
    }
  }, 1500);

  if (shouldRevoke) {
    window.setTimeout(() => {
      URL.revokeObjectURL(href);
    }, 60_000);
  }
  return true;
}

export function canPreviewInline(mimeType: string): boolean {
  return /^(image|video|audio|text)\/|application\/pdf/i.test(mimeType || '');
}
