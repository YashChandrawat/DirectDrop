import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type {
  IncomingOfferFile,
  IncomingTransferOffer,
  LiveTransferMetrics,
  ReceivedFileArtifact,
  SelectedLocalFile,
} from '../../types';
import { DirectDropError } from '../../utils/errors';
import { detectFileCategory } from '../../utils/formatters';
import { EncryptionService } from '../encryption/EncryptionService';
import { createReceiverStorageHandle, type WritableReceiverHandle } from './ReceiverStorage';
import {
  decodeFrame,
  encodeChunkFrame,
  encodeControlFrame,
  type TransferControlMessage,
} from './TransferProtocol';

const HIGH_WATER_MARK = 4 * 1024 * 1024; // 4 MiB send buffer ceiling

interface IncomingFileState {
  meta: IncomingOfferFile;
  hasher: ReturnType<typeof sha256.create>;
  handle: WritableReceiverHandle;
  nextExpectedChunk: number;
  receivedBytes: number;
}

export interface TransferEngineCallbacks {
  onPeerHello?: (peerLabel: string, fingerprint: string) => void;
  onSasConfirm?: (verified: boolean) => void;
  onIncomingOffer?: (offer: IncomingTransferOffer) => void;
  onProgress?: (metrics: LiveTransferMetrics) => void;
  onFileSent?: (file: SelectedLocalFile, sha256Hex: string, durationSeconds: number, verified: boolean) => void;
  onFileReceived?: (artifact: ReceivedFileArtifact, durationSeconds: number) => void;
  onTransferComplete?: (direction: 'sent' | 'received', transferId: string) => void;
  onTransferPaused?: (paused: boolean) => void;
  onTransferCancelled?: (transferId: string) => void;
  onTransferError?: (error: DirectDropError) => void;
  onPeerPong?: (rttMs: number) => void;
}

export class TransferEngine {
  private channel: RTCDataChannel | null = null;
  private encryption: EncryptionService;
  private callbacks: TransferEngineCallbacks;
  private getMaxSafeMessageSize: () => number;
  private incomingQueue: Promise<void> = Promise.resolve();

  private paused = false;
  private cancelled = false;
  private activeTransferId: string | null = null;
  private pendingOfferAccept: {
    transferId: string;
    resolve: (accepted: boolean) => void;
  } | null = null;
  private pendingFileAcks = new Map<string, (ack: { verified: boolean; error?: string }) => void>();

  // Receiver side tracking
  private activeIncomingOffer: IncomingTransferOffer | null = null;
  private currentIncomingFile: IncomingFileState | null = null;
  private receivedTotalBytes = 0;
  private receiveStartTime = 0;
  private currentIncomingFileIndex = 0;

  constructor(
    encryption: EncryptionService,
    callbacks: TransferEngineCallbacks,
    getMaxSafeMessageSize: () => number = () => 65_536
  ) {
    this.encryption = encryption;
    this.callbacks = callbacks;
    this.getMaxSafeMessageSize = getMaxSafeMessageSize;
  }

  attachChannel(channel: RTCDataChannel): void {
    this.channel = channel;
    this.incomingQueue = Promise.resolve();
  }

  detachChannel(): void {
    this.channel = null;
    this.abortActiveIncoming();
    if (this.pendingOfferAccept) {
      this.pendingOfferAccept.resolve(false);
      this.pendingOfferAccept = null;
    }
    for (const [, resolve] of this.pendingFileAcks) {
      resolve({ verified: false, error: 'Connection closed' });
    }
    this.pendingFileAcks.clear();
  }

  async sendHello(peerLabel: string, publicKeyBase64: string): Promise<void> {
    this.ensureChannelOpen();
    const hello: TransferControlMessage = {
      type: 'hello',
      protocolVersion: 1,
      peerLabel,
      publicKey: publicKeyBase64,
    };
    this.channel!.send(JSON.stringify({ __ddHello: true, ...hello }));
  }

  async sendSasConfirm(verified: boolean): Promise<void> {
    await this.sendEncryptedControl({ type: 'sas-confirm', verified });
  }

  async sendPeerPing(): Promise<void> {
    if (!this.channel || this.channel.readyState !== 'open' || !this.encryption.isReady()) {
      return;
    }
    await this.sendEncryptedControl({ type: 'peer-ping', ts: Date.now() });
  }

  async acceptIncomingOffer(transferId: string): Promise<void> {
    await this.sendEncryptedControl({ type: 'offer-accept', transferId });
    this.receiveStartTime = performance.now();
    this.receivedTotalBytes = 0;
    this.currentIncomingFileIndex = 0;
    if (this.activeIncomingOffer) {
      this.callbacks.onProgress?.({
        transferId,
        direction: 'received',
        currentFileName: this.activeIncomingOffer.files[0]?.name ?? '',
        currentFileIndex: 1,
        totalFiles: this.activeIncomingOffer.files.length,
        transferredBytes: 0,
        totalBytes: this.activeIncomingOffer.totalBytes,
        progressPercent: 0,
        speedBytesPerSec: 0,
        etaSeconds: null,
        statusText: 'Ready to receive encrypted chunks',
      });
    }
  }

  async rejectIncomingOffer(transferId: string): Promise<void> {
    await this.sendEncryptedControl({ type: 'offer-reject', transferId });
    this.activeIncomingOffer = null;
    this.abortActiveIncoming();
  }

  async pause(): Promise<void> {
    if (!this.activeTransferId || this.paused) return;
    this.paused = true;
    this.callbacks.onTransferPaused?.(true);
    await this.sendEncryptedControl({ type: 'transfer-pause', transferId: this.activeTransferId }).catch(() => {});
  }

  async resume(): Promise<void> {
    if (!this.activeTransferId || !this.paused) return;
    this.paused = false;
    this.callbacks.onTransferPaused?.(false);
    await this.sendEncryptedControl({ type: 'transfer-resume', transferId: this.activeTransferId }).catch(() => {});
  }

  async cancel(): Promise<void> {
    const id = this.activeTransferId;
    this.cancelled = true;
    this.paused = false;
    if (id) {
      await this.sendEncryptedControl({ type: 'transfer-cancel', transferId: id }).catch(() => {});
      this.callbacks.onTransferCancelled?.(id);
    }
    this.abortActiveIncoming();
    this.activeTransferId = null;
  }

  handleRawMessage(raw: string | ArrayBuffer): Promise<void> {
    this.incomingQueue = this.incomingQueue
      .then(() => this.processRawMessage(raw))
      .catch(() => {
        // Individual errors are reported via callbacks.onTransferError
      });
    return this.incomingQueue;
  }

  private async processRawMessage(raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw) as { __ddHello?: boolean; peerLabel?: string; publicKey?: string };
        if (parsed.__ddHello && typeof parsed.publicKey === 'string') {
          const fingerprint = await this.encryption.deriveSessionKeys(parsed.publicKey);
          this.callbacks.onPeerHello?.(
            typeof parsed.peerLabel === 'string' ? parsed.peerLabel.slice(0, 48) : 'Remote Device',
            fingerprint
          );
        }
      } catch {
        this.callbacks.onTransferError?.(
          new DirectDropError('CRYPTO_HANDSHAKE_FAILED', 'Invalid encryption handshake frame.')
        );
      }
      return;
    }

    let plaintext: Uint8Array;
    try {
      plaintext = await this.encryption.decryptBinary(raw);
    } catch {
      this.callbacks.onTransferError?.(
        new DirectDropError('CRYPTO_HANDSHAKE_FAILED', 'Failed to decrypt incoming peer packet.')
      );
      return;
    }

    const decoded = decodeFrame(plaintext);
    if (!decoded) return;

    if (decoded.kind === 'control') {
      await this.handleControlMessage(decoded.message);
    } else {
      await this.handleChunkFrame(decoded.fileId, decoded.chunkIndex, decoded.data);
    }
  }

  private async handleControlMessage(msg: TransferControlMessage): Promise<void> {
    switch (msg.type) {
      case 'sas-confirm':
        this.callbacks.onSasConfirm?.(msg.verified);
        return;

      case 'file-offer': {
        this.activeTransferId = msg.transferId;
        this.cancelled = false;
        this.paused = false;
        this.activeIncomingOffer = {
          transferId: msg.transferId,
          senderFingerprint: this.encryption.getFingerprint(),
          files: msg.files,
          totalBytes: msg.totalBytes,
          chunkSizeBytes: msg.chunkSizeBytes,
        };
        this.callbacks.onIncomingOffer?.(this.activeIncomingOffer);
        return;
      }

      case 'offer-accept':
        if (this.pendingOfferAccept && this.pendingOfferAccept.transferId === msg.transferId) {
          const { resolve } = this.pendingOfferAccept;
          this.pendingOfferAccept = null;
          resolve(true);
        }
        return;

      case 'offer-reject':
        if (this.pendingOfferAccept && this.pendingOfferAccept.transferId === msg.transferId) {
          const { resolve } = this.pendingOfferAccept;
          this.pendingOfferAccept = null;
          resolve(false);
        }
        return;

      case 'file-start': {
        if (!this.activeIncomingOffer || this.activeIncomingOffer.transferId !== msg.transferId) return;
        const idx = this.activeIncomingOffer.files.findIndex((f) => f.fileId === msg.fileId);
        const meta = this.activeIncomingOffer.files[idx];
        if (!meta) return;
        this.currentIncomingFileIndex = idx + 1;
        this.abortActiveIncoming();
        const handle = await createReceiverStorageHandle(meta.fileId, meta.name);
        this.currentIncomingFile = {
          meta,
          hasher: sha256.create(),
          handle,
          nextExpectedChunk: 0,
          receivedBytes: 0,
        };
        return;
      }

      case 'file-complete': {
        if (!this.currentIncomingFile || this.currentIncomingFile.meta.fileId !== msg.fileId) return;
        const state = this.currentIncomingFile;
        this.currentIncomingFile = null;

        const computedHex = bytesToHex(state.hasher.digest());
        const verified = computedHex === msg.sha256.toLowerCase();

        if (!verified) {
          await state.handle.abort();
          await this.sendEncryptedControl({
            type: 'file-ack',
            transferId: msg.transferId,
            fileId: msg.fileId,
            verified: false,
            error: 'SHA-256 checksum mismatch',
          });
          this.callbacks.onTransferError?.(
            new DirectDropError('CHECKSUM_MISMATCH', `Integrity check failed for ${state.meta.name}.`)
          );
          return;
        }

        const { blob, file, downloadUrl, cleanup } = await state.handle.finalize(
          state.meta.mimeType,
          state.meta.name
        );
        const durationSeconds = Math.max(0.05, (performance.now() - this.receiveStartTime) / 1000);
        const artifact: ReceivedFileArtifact = {
          fileId: state.meta.fileId,
          name: state.meta.name,
          relativePath: state.meta.relativePath,
          sizeBytes: state.meta.sizeBytes,
          mimeType: state.meta.mimeType,
          category: detectFileCategory(state.meta.name, state.meta.mimeType),
          sha256: computedHex,
          verified: true,
          downloadUrl,
          blob,
          file,
          receivedAt: new Date().toISOString(),
          cleanup,
        };

        this.callbacks.onFileReceived?.(artifact, durationSeconds);
        await this.sendEncryptedControl({
          type: 'file-ack',
          transferId: msg.transferId,
          fileId: msg.fileId,
          verified: true,
        });

        // Check if last file in offer
        if (
          this.activeIncomingOffer &&
          this.currentIncomingFileIndex >= this.activeIncomingOffer.files.length
        ) {
          const completedId = this.activeIncomingOffer.transferId;
          this.activeIncomingOffer = null;
          this.activeTransferId = null;
          this.callbacks.onTransferComplete?.('received', completedId);
        }
        return;
      }

      case 'file-ack': {
        const resolver = this.pendingFileAcks.get(msg.fileId);
        if (resolver) {
          this.pendingFileAcks.delete(msg.fileId);
          resolver({ verified: msg.verified, error: msg.error });
        }
        return;
      }

      case 'transfer-pause':
        this.paused = true;
        this.callbacks.onTransferPaused?.(true);
        return;

      case 'transfer-resume':
        this.paused = false;
        this.callbacks.onTransferPaused?.(false);
        return;

      case 'transfer-cancel':
        this.cancelled = true;
        this.paused = false;
        this.abortActiveIncoming();
        this.activeIncomingOffer = null;
        this.activeTransferId = null;
        this.callbacks.onTransferCancelled?.(msg.transferId);
        return;

      case 'peer-ping':
        await this.sendEncryptedControl({ type: 'peer-pong', ts: msg.ts }).catch(() => {});
        return;

      case 'peer-pong':
        this.callbacks.onPeerPong?.(Math.max(0, Date.now() - msg.ts));
        return;

      default:
        return;
    }
  }

  private async handleChunkFrame(fileId: string, chunkIndex: number, data: Uint8Array): Promise<void> {
    const state = this.currentIncomingFile;
    if (!state || state.meta.fileId !== fileId) return;
    // Duplicate chunk guard
    if (chunkIndex !== state.nextExpectedChunk) return;

    state.nextExpectedChunk += 1;
    state.hasher.update(data);
    await state.handle.writeChunk(data);
    state.receivedBytes += data.byteLength;
    this.receivedTotalBytes += data.byteLength;

    if (this.activeIncomingOffer) {
      const elapsedSec = Math.max(0.1, (performance.now() - this.receiveStartTime) / 1000);
      const speed = this.receivedTotalBytes / elapsedSec;
      const total = this.activeIncomingOffer.totalBytes;
      const remaining = Math.max(0, total - this.receivedTotalBytes);
      const progressPercent = total > 0 ? Math.min(100, (this.receivedTotalBytes / total) * 100) : 100;

      this.callbacks.onProgress?.({
        transferId: this.activeIncomingOffer.transferId,
        direction: 'received',
        currentFileName: state.meta.name,
        currentFileIndex: this.currentIncomingFileIndex,
        totalFiles: this.activeIncomingOffer.files.length,
        transferredBytes: this.receivedTotalBytes,
        totalBytes: total,
        progressPercent,
        speedBytesPerSec: speed,
        etaSeconds: speed > 0 ? remaining / speed : null,
        statusText: `Decrypting & verifying ${state.meta.name}`,
      });
    }
  }

  async sendFiles(files: SelectedLocalFile[], chunkSizeBytes: number): Promise<void> {
    this.ensureChannelOpen();
    if (!this.encryption.isReady()) {
      throw new DirectDropError('CRYPTO_HANDSHAKE_FAILED', 'Encryption session is not ready.');
    }

    const transferId = `tx_${crypto.randomUUID().slice(0, 12)}`;
    this.activeTransferId = transferId;
    this.paused = false;
    this.cancelled = false;

    const maxWireMessage = this.getMaxSafeMessageSize();
    const safeChunkSizeBytes = Math.max(8_192, Math.min(chunkSizeBytes, maxWireMessage - 512));

    const totalBytes = files.reduce((acc, f) => acc + f.sizeBytes, 0);
    const offerFiles: IncomingOfferFile[] = files.map((f) => ({
      fileId: f.id,
      name: f.name,
      relativePath: f.relativePath,
      sizeBytes: f.sizeBytes,
      mimeType: f.mimeType || 'application/octet-stream',
      totalChunks: f.sizeBytes === 0 ? 0 : Math.ceil(f.sizeBytes / safeChunkSizeBytes),
    }));

    this.callbacks.onProgress?.({
      transferId,
      direction: 'sent',
      currentFileName: files[0]?.name ?? '',
      currentFileIndex: 1,
      totalFiles: files.length,
      transferredBytes: 0,
      totalBytes,
      progressPercent: 0,
      speedBytesPerSec: 0,
      etaSeconds: null,
      statusText: 'Waiting for recipient to accept',
    });

    const acceptedPromise = new Promise<boolean>((resolve) => {
      this.pendingOfferAccept = { transferId, resolve };
    });

    await this.sendEncryptedControl({
      type: 'file-offer',
      transferId,
      chunkSizeBytes: safeChunkSizeBytes,
      totalBytes,
      files: offerFiles,
    });

    const accepted = await acceptedPromise;
    if (!accepted) {
      this.activeTransferId = null;
      throw new DirectDropError('TRANSFER_REJECTED', 'The receiving device declined the transfer.');
    }

    let sentTotalBytes = 0;
    const transferStart = performance.now();

    for (let i = 0; i < files.length; i += 1) {
      if (this.cancelled) {
        throw new DirectDropError('TRANSFER_CANCELLED', 'Transfer was cancelled.');
      }

      const item = files[i];
      const fileStart = performance.now();
      const hasher = sha256.create();

      await this.sendEncryptedControl({
        type: 'file-start',
        transferId,
        fileId: item.id,
      });

      let offset = 0;
      let chunkIndex = 0;

      // Loop supports 0-byte files cleanly (0 chunks sent, valid SHA-256 of empty bytes)
      while (offset < item.sizeBytes) {
        while (this.paused && !this.cancelled) {
          await new Promise((r) => window.setTimeout(r, 120));
        }
        if (this.cancelled) {
          throw new DirectDropError('TRANSFER_CANCELLED', 'Transfer was cancelled.');
        }

        await this.waitForBackpressure();

        const end = Math.min(item.sizeBytes, offset + safeChunkSizeBytes);
        const sliceBuffer = await item.file.slice(offset, end).arrayBuffer();
        const chunkBytes = new Uint8Array(sliceBuffer);
        hasher.update(chunkBytes);

        const frame = encodeChunkFrame(item.id, chunkIndex, chunkBytes);
        const encryptedPacket = await this.encryption.encryptBinary(frame);
        this.ensureChannelOpen();
        this.channel!.send(encryptedPacket);

        offset = end;
        chunkIndex += 1;
        sentTotalBytes += chunkBytes.byteLength;

        const elapsedSec = Math.max(0.1, (performance.now() - transferStart) / 1000);
        const speed = sentTotalBytes / elapsedSec;
        const remaining = Math.max(0, totalBytes - sentTotalBytes);
        const progressPercent = totalBytes > 0 ? Math.min(100, (sentTotalBytes / totalBytes) * 100) : 100;

        this.callbacks.onProgress?.({
          transferId,
          direction: 'sent',
          currentFileName: item.name,
          currentFileIndex: i + 1,
          totalFiles: files.length,
          transferredBytes: sentTotalBytes,
          totalBytes,
          progressPercent,
          speedBytesPerSec: speed,
          etaSeconds: speed > 0 ? remaining / speed : null,
          statusText: `Encrypting & sending ${item.name}`,
        });
      }

      const fileSha256 = bytesToHex(hasher.digest());
      const ackPromise = new Promise<{ verified: boolean; error?: string }>((resolve) => {
        this.pendingFileAcks.set(item.id, resolve);
      });

      this.callbacks.onProgress?.({
        transferId,
        direction: 'sent',
        currentFileName: item.name,
        currentFileIndex: i + 1,
        totalFiles: files.length,
        transferredBytes: sentTotalBytes,
        totalBytes,
        progressPercent: totalBytes > 0 ? Math.min(100, (sentTotalBytes / totalBytes) * 100) : 100,
        speedBytesPerSec: sentTotalBytes / Math.max(0.1, (performance.now() - transferStart) / 1000),
        etaSeconds: 0,
        statusText: `Verifying SHA-256 on peer for ${item.name}`,
      });

      await this.sendEncryptedControl({
        type: 'file-complete',
        transferId,
        fileId: item.id,
        sha256: fileSha256,
      });

      const ack = await ackPromise;
      const durationSeconds = Math.max(0.05, (performance.now() - fileStart) / 1000);
      this.callbacks.onFileSent?.(item, fileSha256, durationSeconds, ack.verified);

      if (!ack.verified) {
        this.activeTransferId = null;
        throw new DirectDropError('CHECKSUM_MISMATCH', ack.error ?? `Peer failed to verify ${item.name}.`);
      }
    }

    this.activeTransferId = null;
    this.callbacks.onTransferComplete?.('sent', transferId);
  }

  private async sendEncryptedControl(msg: TransferControlMessage): Promise<void> {
    this.ensureChannelOpen();
    const frame = encodeControlFrame(msg);
    const packet = await this.encryption.encryptBinary(frame);
    this.channel!.send(packet);
  }

  private async waitForBackpressure(): Promise<void> {
    const dc = this.channel;
    if (!dc || dc.bufferedAmount < HIGH_WATER_MARK) return;
    await new Promise<void>((resolve) => {
      const finish = () => {
        dc.removeEventListener('bufferedamountlow', finish);
        dc.removeEventListener('close', finish);
        resolve();
      };
      dc.addEventListener('bufferedamountlow', finish, { once: true });
      dc.addEventListener('close', finish, { once: true });
      window.setTimeout(finish, 250);
    });
  }

  private abortActiveIncoming(): void {
    if (this.currentIncomingFile) {
      const file = this.currentIncomingFile;
      this.currentIncomingFile = null;
      void file.handle.abort();
    }
  }

  private ensureChannelOpen(): void {
    if (!this.channel || this.channel.readyState !== 'open') {
      throw new DirectDropError('PEER_DISCONNECTED', 'Peer data channel is not open.');
    }
  }
}
