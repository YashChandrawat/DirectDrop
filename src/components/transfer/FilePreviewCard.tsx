import {
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileText,
  FileVideo,
  File as FileIcon,
  X,
} from 'lucide-react';
import type { FileCategory, SelectedLocalFile } from '../../types';
import { formatBytes } from '../../utils/formatters';

const CATEGORY_ICONS: Record<FileCategory, typeof FileIcon> = {
  image: FileImage,
  video: FileVideo,
  audio: FileAudio,
  document: FileText,
  archive: FileArchive,
  code: FileCode2,
  other: FileIcon,
};

interface FilePreviewCardProps {
  item: SelectedLocalFile;
  onRemove: (id: string) => void;
  disabled?: boolean;
}

export function FilePreviewCard({ item, onRemove, disabled = false }: FilePreviewCardProps) {
  const Icon = CATEGORY_ICONS[item.category];

  return (
    <div className="flex items-center gap-3.5 py-3 px-4 rounded-xl bg-surface-elevated/60 border border-border-subtle hover:border-border-strong transition-colors">
      {item.previewUrl ? (
        <img
          src={item.previewUrl}
          alt={item.name}
          className="h-10 w-10 rounded-lg object-cover shrink-0 border border-border-subtle"
        />
      ) : (
        <div className="h-10 w-10 rounded-lg bg-surface-card border border-border-subtle flex items-center justify-center shrink-0">
          <Icon className="h-4 w-4 text-accent-violet" />
        </div>
      )}

      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-content-primary truncate">{item.name}</p>
        <p className="text-xs text-content-secondary tabular-nums truncate">
          {formatBytes(item.sizeBytes)}
          {item.relativePath !== item.name ? ` · ${item.relativePath}` : ''}
        </p>
      </div>

      <button
        type="button"
        disabled={disabled}
        onClick={() => onRemove(item.id)}
        aria-label={`Remove ${item.name}`}
        className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-content-muted hover:text-accent-danger hover:bg-surface-card transition-colors cursor-pointer disabled:opacity-40 shrink-0"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
