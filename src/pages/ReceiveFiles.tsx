import {
  AlertTriangle,
  Check,
  Download,
  ExternalLink,
  FileDown,
  Link2,
  Share,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo } from 'react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ProgressRing } from '../components/ui/ProgressRing';
import { StatusIndicator } from '../components/ui/StatusIndicator';
import { useAppStore } from '../stores/useAppStore';
import { useSessionStore } from '../stores/useSessionStore';
import { useToastStore } from '../stores/useToastStore';
import type { ReceivedFileArtifact } from '../types';
import {
  canPreviewInline,
  canShareArtifacts,
  isInAppBrowser,
  isIosDevice,
  isMobileDevice,
  sanitizeDownloadName,
  saveArtifactToDownloads,
  shareArtifactsToDevice,
} from '../utils/download';
import { formatBytes, formatDurationSeconds, formatSpeed } from '../utils/formatters';

export function ReceiveFiles() {
  const setPairingModalOpen = useAppStore((s) => s.setPairingModalOpen);
  const pushToast = useToastStore((s) => s.push);
  const {
    machineState,
    activePeer,
    incomingOffer,
    liveMetrics,
    receivedFiles,
    acceptIncomingOffer,
    rejectIncomingOffer,
    cancelTransfer,
    removeReceivedArtifact,
    clearReceivedArtifacts,
  } = useSessionStore();

  const onIos = useMemo(() => isIosDevice(), []);
  const onMobile = useMemo(() => isMobileDevice(), []);
  const inAppBrowser = useMemo(() => isInAppBrowser(), []);
  const canShareAll = useMemo(
    () => onMobile && receivedFiles.length > 1 && canShareArtifacts(receivedFiles),
    [onMobile, receivedFiles]
  );

  const isReceiving =
    (machineState === 'transferring' || machineState === 'paused' || machineState === 'verifying') &&
    liveMetrics.direction === 'received';

  const handleSaveToFiles = async (file: ReceivedFileArtifact) => {
    const result = await shareArtifactsToDevice([file]);
    if (result === 'unsupported') {
      const ok = saveArtifactToDownloads(file);
      if (!ok) {
        pushToast({
          type: 'error',
          title: 'Could not save file',
          description: 'Please open this page in Chrome or Safari and try again.',
        });
      }
    }
  };

  const handleSaveAll = async () => {
    const result = await shareArtifactsToDevice(receivedFiles);
    if (result === 'unsupported') {
      for (const file of receivedFiles) {
        saveArtifactToDownloads(file);
      }
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-content-primary tracking-tight">
            Receive files
          </h2>
          <p className="text-sm text-content-secondary mt-1">
            Incoming files are decrypted in-browser and verified against the sender's SHA-256 digest before download.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <StatusIndicator state={machineState} compact />
          <Button variant={activePeer ? 'secondary' : 'primary'} size="sm" onClick={() => setPairingModalOpen(true)}>
            <Link2 className="h-3.5 w-3.5" />
            <span>{activePeer ? activePeer.label : 'Pair Sender'}</span>
          </Button>
        </div>
      </div>

      {/* Incoming Offer Review */}
      {incomingOffer && !isReceiving ? (
        <Card className="p-6 border-accent-cyan/40 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border-subtle">
            <div>
              <h3 className="text-base font-semibold text-content-primary">
                Incoming encrypted transfer
              </h3>
              <p className="text-sm text-content-secondary mt-0.5 tabular-nums">
                {incomingOffer.files.length} file{incomingOffer.files.length === 1 ? '' : 's'} · {formatBytes(incomingOffer.totalBytes)} total
              </p>
            </div>
            <span className="font-mono text-xs text-accent-cyan tabular-nums">
              SAS: {incomingOffer.senderFingerprint}
            </span>
          </div>

          <div className="space-y-2 max-h-56 overflow-y-auto">
            {incomingOffer.files.map((f) => (
              <div
                key={f.fileId}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-surface-elevated/60 text-sm"
              >
                <span className="truncate text-content-primary font-medium">{f.name}</span>
                <span className="text-xs font-mono text-content-secondary tabular-nums shrink-0">
                  {formatBytes(f.sizeBytes)}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button variant="cyan" size="md" onClick={() => void acceptIncomingOffer()}>
              <Check className="h-4 w-4" />
              <span>Accept & Receive</span>
            </Button>
            <Button variant="danger" size="md" onClick={() => void rejectIncomingOffer()}>
              <X className="h-4 w-4" />
              <span>Decline</span>
            </Button>
          </div>
        </Card>
      ) : null}

      {/* Live Receiving Progress */}
      {isReceiving ? (
        <Card className="p-6 sm:p-8">
          <div className="flex flex-col md:flex-row items-center gap-8">
            <ProgressRing
              percent={liveMetrics.progressPercent}
              sublabel={`${liveMetrics.currentFileIndex}/${liveMetrics.totalFiles}`}
            />
            <div className="flex-1 w-full space-y-4">
              <div>
                <p className="text-base font-semibold text-content-primary truncate">
                  {liveMetrics.currentFileName}
                </p>
                <p className="text-sm text-content-secondary mt-0.5">{liveMetrics.statusText}</p>
              </div>
              <div className="grid grid-cols-3 gap-4 pt-2 border-t border-border-subtle">
                <div>
                  <p className="text-xs text-content-muted">Received</p>
                  <p className="text-sm font-mono font-medium text-content-primary tabular-nums mt-0.5">
                    {formatBytes(liveMetrics.transferredBytes)} / {formatBytes(liveMetrics.totalBytes)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-content-muted">Speed</p>
                  <p className="text-sm font-mono font-medium text-accent-cyan tabular-nums mt-0.5">
                    {formatSpeed(liveMetrics.speedBytesPerSec)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-content-muted">ETA</p>
                  <p className="text-sm font-mono font-medium text-content-primary tabular-nums mt-0.5">
                    {formatDurationSeconds(liveMetrics.etaSeconds)}
                  </p>
                </div>
              </div>
              <Button variant="danger" size="sm" onClick={() => void cancelTransfer()}>
                <X className="h-3.5 w-3.5" />
                <span>Cancel Receive</span>
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {/* Received Verified Files */}
      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border-subtle">
          <h3 className="text-base font-semibold text-content-primary tabular-nums">
            Ready to download{receivedFiles.length > 0 ? ` · ${receivedFiles.length}` : ''}
          </h3>
          {receivedFiles.length > 0 ? (
            <div className="flex items-center gap-2">
              {canShareAll ? (
                <Button variant="cyan" size="sm" onClick={() => void handleSaveAll()}>
                  <Share className="h-3.5 w-3.5" />
                  <span>Save All</span>
                </Button>
              ) : null}
              <Button variant="ghost" size="sm" onClick={clearReceivedArtifacts}>
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear List</span>
              </Button>
            </div>
          ) : null}
        </div>

        {inAppBrowser && receivedFiles.length > 0 ? (
          <div className="mt-3 flex items-start gap-2 text-xs text-accent-warning bg-accent-warning/10 border border-accent-warning/25 rounded-xl px-3.5 py-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <p>
              You opened DirectDrop inside an in-app browser, which often blocks file downloads on Android. Tap the menu icon (<strong>⋮</strong>) and choose <strong>Open in Chrome</strong> (or <strong>Open in Browser</strong>).
            </p>
          </div>
        ) : null}

        {onIos && receivedFiles.length > 0 ? (
          <p className="mt-3 text-xs text-content-secondary bg-surface-elevated/60 rounded-xl px-3.5 py-2.5">
            iPhone &amp; iPad tip: Tap <strong className="text-content-primary">Save to Files</strong>, then choose{' '}
            <strong className="text-content-primary">Save to Files → On My iPhone</strong> to store directly on your device instead of iCloud Drive.
          </p>
        ) : null}

        {receivedFiles.length > 0 ? (
          <div className="divide-y divide-border-subtle pt-1">
            {receivedFiles.map((file) => {
              const showMobileShare = onMobile && canShareArtifacts([file]);
              const safeName = sanitizeDownloadName(file.name);
              const previewable = canPreviewInline(file.mimeType);
              return (
                <div key={file.fileId} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-content-primary truncate">{file.name}</p>
                      <ShieldCheck className="h-3.5 w-3.5 text-accent-success shrink-0" />
                    </div>
                    <p className="text-xs text-content-secondary tabular-nums font-mono truncate">
                      {formatBytes(file.sizeBytes)} · SHA-256: {file.sha256.slice(0, 16)}…
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {showMobileShare ? (
                      <button
                        type="button"
                        onClick={() => void handleSaveToFiles(file)}
                        className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-accent-cyan text-[#061318] text-xs font-semibold hover:brightness-105 transition whitespace-nowrap cursor-pointer"
                      >
                        <Share className="h-3.5 w-3.5" />
                        <span>Save to Files</span>
                      </button>
                    ) : null}

                    {/* Real anchor tag works natively in Android Chrome, Samsung Internet, and Desktop */}
                    <a
                      href={file.downloadUrl}
                      download={safeName}
                      onClick={() => {
                        if (onIos && !showMobileShare) {
                          pushToast({
                            type: 'info',
                            title: 'Download started',
                            description: 'Check Safari Downloads (or iOS Settings → Safari → Downloads → On My iPhone).',
                          });
                        }
                      }}
                      className={
                        showMobileShare
                          ? 'inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-border-subtle bg-surface-elevated text-content-primary text-xs font-medium hover:bg-surface-hover transition whitespace-nowrap'
                          : 'inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-accent-cyan text-[#061318] text-xs font-semibold hover:brightness-105 transition whitespace-nowrap'
                      }
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{showMobileShare ? 'Download' : 'Save File'}</span>
                    </a>

                    {onMobile && previewable ? (
                      <a
                        href={file.downloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-border-subtle bg-surface-elevated text-content-secondary text-xs font-medium hover:text-content-primary transition whitespace-nowrap"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Open</span>
                      </a>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => removeReceivedArtifact(file.fileId)}
                      aria-label={`Remove ${file.name}`}
                      className="h-9 w-9 rounded-xl inline-flex items-center justify-center text-content-muted hover:text-accent-danger hover:bg-surface-elevated cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            icon={FileDown}
            title={activePeer ? 'Listening for incoming files' : 'No active sender connected'}
            description={
              activePeer
                ? 'When your paired peer starts sending files, they will appear here for review and download.'
                : 'Pair with a sending device to receive encrypted files directly in your browser.'
            }
            action={
              !activePeer ? (
                <Button variant="secondary" size="sm" onClick={() => setPairingModalOpen(true)}>
                  Pair a Device
                </Button>
              ) : undefined
            }
          />
        )}
      </Card>
    </div>
  );
}
