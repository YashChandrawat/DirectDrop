import { Link2, Pause, Play, Send, ShieldCheck, Trash2, X } from 'lucide-react';
import { DropZone } from '../components/transfer/DropZone';
import { FilePreviewCard } from '../components/transfer/FilePreviewCard';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ProgressRing } from '../components/ui/ProgressRing';
import { useAppStore } from '../stores/useAppStore';
import { useSessionStore } from '../stores/useSessionStore';
import { useToastStore } from '../stores/useToastStore';
import { useTransferStore } from '../stores/useTransferStore';
import { formatBytes, formatDurationSeconds, formatSpeed } from '../utils/formatters';

export function SendFiles() {
  const stagedFiles = useTransferStore((s) => s.stagedFiles);
  const addFiles = useTransferStore((s) => s.addFiles);
  const removeFile = useTransferStore((s) => s.removeFile);
  const clearFiles = useTransferStore((s) => s.clearFiles);

  const setPairingModalOpen = useAppStore((s) => s.setPairingModalOpen);
  const chunkSizeBytes = useAppStore((s) => s.settings.chunkSizeBytes);
  const pushToast = useToastStore((s) => s.push);

  const {
    machineState,
    activePeer,
    liveMetrics,
    isPaused,
    sendStagedFiles,
    pauseTransfer,
    resumeTransfer,
    cancelTransfer,
  } = useSessionStore();

  const totalBytes = stagedFiles.reduce((sum, f) => sum + f.sizeBytes, 0);
  const isSending =
    (machineState === 'transferring' || machineState === 'paused' || machineState === 'verifying') &&
    liveMetrics.direction === 'sent';

  const handleFilesAdded = (list: FileList | File[]) => {
    const addedCount = addFiles(list);
    if (addedCount > 0) {
      pushToast({
        type: 'info',
        title: `Added ${addedCount} file${addedCount === 1 ? '' : 's'}`,
        description: 'Ready to send directly peer-to-peer.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-content-primary tracking-tight">
            Send encrypted files
          </h2>
          <p className="text-sm text-content-secondary mt-1">
            Files are chunked at {formatBytes(chunkSizeBytes)}, encrypted with AES-256-GCM, and streamed directly to your peer.
          </p>
        </div>

        <Button
          variant={activePeer ? 'secondary' : 'primary'}
          size="sm"
          onClick={() => setPairingModalOpen(true)}
        >
          <Link2 className="h-3.5 w-3.5" />
          <span>{activePeer ? `Paired · ${activePeer.label}` : 'Pair Receiving Device'}</span>
        </Button>
      </div>

      <DropZone onFilesAdded={handleFilesAdded} />

      {isSending ? (
        <Card className="p-6 sm:p-8">
          <div className="flex flex-col md:flex-row items-center gap-8">
            <ProgressRing
              percent={liveMetrics.progressPercent}
              sublabel={isPaused ? 'Paused' : `${liveMetrics.currentFileIndex}/${liveMetrics.totalFiles}`}
            />

            <div className="flex-1 w-full space-y-4">
              <div>
                <p className="text-base font-semibold text-content-primary truncate">
                  {liveMetrics.currentFileName || 'Preparing transfer'}
                </p>
                <p className="text-sm text-content-secondary mt-0.5">{liveMetrics.statusText}</p>
              </div>

              <div className="grid grid-cols-3 gap-4 pt-2 border-t border-border-subtle">
                <div>
                  <p className="text-xs text-content-muted">Transferred</p>
                  <p className="text-sm font-mono font-medium text-content-primary tabular-nums mt-0.5">
                    {formatBytes(liveMetrics.transferredBytes)} / {formatBytes(liveMetrics.totalBytes)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-content-muted">Speed</p>
                  <p className="text-sm font-mono font-medium text-accent-cyan tabular-nums mt-0.5">
                    {isPaused ? '0 KB/s' : formatSpeed(liveMetrics.speedBytesPerSec)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-content-muted">ETA</p>
                  <p className="text-sm font-mono font-medium text-content-primary tabular-nums mt-0.5">
                    {isPaused ? 'Paused' : formatDurationSeconds(liveMetrics.etaSeconds)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 pt-2">
                {isPaused ? (
                  <Button variant="primary" size="sm" onClick={() => void resumeTransfer()}>
                    <Play className="h-3.5 w-3.5" />
                    <span>Resume</span>
                  </Button>
                ) : (
                  <Button variant="secondary" size="sm" onClick={() => void pauseTransfer()}>
                    <Pause className="h-3.5 w-3.5" />
                    <span>Pause</span>
                  </Button>
                )}
                <Button variant="danger" size="sm" onClick={() => void cancelTransfer()}>
                  <X className="h-3.5 w-3.5" />
                  <span>Cancel</span>
                </Button>
              </div>
            </div>
          </div>
        </Card>
      ) : null}

      {stagedFiles.length > 0 ? (
        <Card className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border-subtle">
            <div>
              <h3 className="text-base font-semibold text-content-primary tabular-nums">
                Staged queue · {stagedFiles.length} {stagedFiles.length === 1 ? 'item' : 'items'}
              </h3>
              <p className="text-xs text-content-secondary tabular-nums mt-0.5">
                Total size: {formatBytes(totalBytes)}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" disabled={isSending} onClick={clearFiles}>
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear All</span>
              </Button>
              <Button
                variant="primary"
                size="md"
                disabled={isSending}
                onClick={() => void sendStagedFiles()}
              >
                <Send className="h-4 w-4" />
                <span>{activePeer ? 'Send Encrypted Files' : 'Pair & Send'}</span>
              </Button>
            </div>
          </div>

          <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
            {stagedFiles.map((item) => (
              <FilePreviewCard
                key={item.id}
                item={item}
                onRemove={removeFile}
                disabled={isSending}
              />
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs text-content-muted pt-2 border-t border-border-subtle">
            <ShieldCheck className="h-3.5 w-3.5 text-accent-success shrink-0" />
            <span>SHA-256 integrity hash is computed during transfer and verified by the recipient before saving.</span>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
