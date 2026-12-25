export type PageId =
  | 'dashboard'
  | 'send'
  | 'receive'
  | 'devices'
  | 'history'
  | 'settings';

export type ConnectionMode = 'local_wifi' | 'mobile_hotspot' | 'remote';

export type ThemePreference = 'dark' | 'light' | 'system';

export type ConnectionMachineState =
  | 'idle'
  | 'initializing'
  | 'pairing'
  | 'waiting_for_peer'
  | 'negotiating'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'transferring'
  | 'paused'
  | 'verifying'
  | 'completed'
  | 'failed'
  | 'disconnected'
  | 'cancelled';

export type TransportPathType = 'unknown' | 'direct-local' | 'direct-srflx' | 'turn-relayed';

export type TransferDirection = 'sent' | 'received';

export type TransferStatus = 'completed' | 'failed' | 'cancelled';

export type FileCategory = 'image' | 'video' | 'audio' | 'document' | 'archive' | 'code' | 'other';

export interface ActivePeerInfo {
  peerId: string;
  label: string;
  role: 'host' | 'guest';
  mode: ConnectionMode;
  transportPath: TransportPathType;
  fingerprint: string;
  fingerprintVerified: boolean;
  connectedAt: string;
}

export interface LocalTransferRecord {
  id: string;
  fileName: string;
  sizeBytes: number;
  mimeType: string;
  category: FileCategory;
  direction: TransferDirection;
  status: TransferStatus;
  peerLabel: string;
  mode: ConnectionMode;
  sha256: string;
  verified: boolean;
  durationSeconds: number;
  completedAt: string;
  errorMessage?: string;
}

export interface SelectedLocalFile {
  id: string;
  file: File;
  name: string;
  relativePath: string;
  sizeBytes: number;
  mimeType: string;
  category: FileCategory;
  previewUrl?: string;
}

export interface IncomingOfferFile {
  fileId: string;
  name: string;
  relativePath: string;
  sizeBytes: number;
  mimeType: string;
  totalChunks: number;
}

export interface IncomingTransferOffer {
  transferId: string;
  senderFingerprint: string;
  files: IncomingOfferFile[];
  totalBytes: number;
  chunkSizeBytes: number;
}

export interface ReceivedFileArtifact {
  fileId: string;
  name: string;
  relativePath: string;
  sizeBytes: number;
  mimeType: string;
  category: FileCategory;
  sha256: string;
  verified: boolean;
  downloadUrl: string;
  blob?: Blob;
  file?: File;
  receivedAt: string;
  cleanup?: () => void;
}

export interface LiveTransferMetrics {
  transferId: string | null;
  direction: TransferDirection | null;
  currentFileName: string;
  currentFileIndex: number;
  totalFiles: number;
  transferredBytes: number;
  totalBytes: number;
  progressPercent: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  statusText: string;
}

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  description?: string;
}

export interface AppSettings {
  theme: ThemePreference;
  defaultMode: ConnectionMode;
  chunkSizeBytes: 65536 | 262144 | 524288;
  autoVerifyChecksum: boolean;
  requireManualAccept: boolean;
  requireSasVerification: boolean;
  transferNotifications: boolean;
  autoClearStagedAfterSend: boolean;
  privacyModeHideCodeByDefault: boolean;
}
