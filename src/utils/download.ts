import type { ReceivedFileArtifact } from '../types';

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isClassicIos = /iPad|iPhone|iPod/i.test(ua);
  const isIpadOs = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return isClassicIos || isIpadOs;
}

export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return isIosDevice() || /Android|webOS|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent || '');
}

function artifactToShareableFile(artifact: ReceivedFileArtifact): File | null {
  if (artifact.file instanceof File) {
    return artifact.file;
  }
  if (artifact.blob) {
    return new File([artifact.blob], artifact.name, {
      type: artifact.mimeType || 'application/octet-stream',
    });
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
 * Forces a direct browser download using a standalone octet-stream Blob URL so
 * Android Chrome, iOS Safari, and Desktop browsers save to Downloads instead of
 * opening an inline preview or failing on an OPFS-backed lazy Blob reference.
 */
export function saveArtifactToDownloads(artifact: ReceivedFileArtifact): boolean {
  let href = artifact.downloadUrl;
  let shouldRevoke = false;

  if (artifact.blob) {
    const forcedDownloadBlob = new Blob([artifact.blob], {
      type: 'application/octet-stream',
    });
    href = URL.createObjectURL(forcedDownloadBlob);
    shouldRevoke = true;
  }

  if (!href) return false;

  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = artifact.name;
  anchor.rel = 'noopener noreferrer';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  if (shouldRevoke) {
    // Wait long enough for mobile download managers (Android Chrome / iOS Safari)
    // to finish reading the object URL before revoking it.
    window.setTimeout(() => {
      URL.revokeObjectURL(href);
    }, 60_000);
  }
  return true;
}
