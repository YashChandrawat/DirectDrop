import type { TransportPathType } from '../../types';
import { DirectDropError } from '../../utils/errors';

export interface OfflineSdpBundle {
  version: 1;
  kind: 'offer' | 'answer';
  sessionId: string;
  sdp: string;
  candidates?: RTCIceCandidateInit[];
  peerLabel: string;
  createdAt: number;
}

export interface ConnectionManagerCallbacks {
  onIceCandidate?: (candidate: RTCIceCandidateInit) => void;
  onDataChannelOpen?: (channel: RTCDataChannel) => void;
  onDataChannelClose?: () => void;
  onDataChannelMessage?: (data: string | ArrayBuffer) => void;
  onConnectionStateChange?: (state: RTCPeerConnectionState) => void;
  onTransportPathChange?: (path: TransportPathType) => void;
}

export class ConnectionManager {
  private pc: RTCPeerConnection | null = null;
  private channel: RTCDataChannel | null = null;
  private pendingCandidates: RTCIceCandidateInit[] = [];
  private localCandidates: RTCIceCandidateInit[] = [];
  private iceGatherDoneWaiters: Array<() => void> = [];
  private remoteDescriptionSet = false;
  private callbacks: ConnectionManagerCallbacks;

  constructor(callbacks: ConnectionManagerCallbacks = {}) {
    this.callbacks = callbacks;
  }

  initialize(config: RTCConfiguration): RTCPeerConnection {
    this.close();
    if (typeof RTCPeerConnection === 'undefined') {
      throw new DirectDropError('WEBRTC_UNSUPPORTED', 'Your browser does not support WebRTC.');
    }

    const pc = new RTCPeerConnection(config);
    this.pc = pc;
    this.pendingCandidates = [];
    this.localCandidates = [];
    this.iceGatherDoneWaiters = [];
    this.remoteDescriptionSet = false;

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        const json = event.candidate.toJSON();
        this.localCandidates.push(json);
        this.callbacks.onIceCandidate?.(json);
      } else {
        // null candidate signals ICE gathering is complete across all browsers (including Safari)
        const waiters = this.iceGatherDoneWaiters.splice(0);
        for (const resolve of waiters) resolve();
      }
    };

    pc.onconnectionstatechange = () => {
      this.callbacks.onConnectionStateChange?.(pc.connectionState);
      if (pc.connectionState === 'connected') {
        void this.detectTransportPath();
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed') {
        this.callbacks.onConnectionStateChange?.('failed');
      } else if (pc.iceConnectionState === 'disconnected') {
        this.callbacks.onConnectionStateChange?.('disconnected');
      } else if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
        this.callbacks.onConnectionStateChange?.('connected');
        void this.detectTransportPath();
      }
    };

    pc.ondatachannel = (event) => {
      this.attachDataChannel(event.channel);
    };

    return pc;
  }

  createOfferDataChannel(): RTCDataChannel {
    if (!this.pc) {
      throw new DirectDropError('WEBRTC_NOT_READY', 'Peer connection is not initialized.');
    }
    const dc = this.pc.createDataChannel('directdrop-v1', {
      ordered: true,
    });
    this.attachDataChannel(dc);
    return dc;
  }

  getDataChannel(): RTCDataChannel | null {
    return this.channel;
  }

  getDataChannelState(): RTCDataChannelState | 'closed' {
    return this.channel ? this.channel.readyState : 'closed';
  }

  getConnectionState(): RTCPeerConnectionState | 'closed' {
    return this.pc ? this.pc.connectionState : 'closed';
  }

  getIceConnectionState(): RTCIceConnectionState | 'closed' {
    return this.pc ? this.pc.iceConnectionState : 'closed';
  }

  /**
   * Returns a conservative maximum single DataChannel message size that works
   * across Chrome, Edge, Firefox, and Safari without exceeding SCTP limits.
   */
  getMaxSafeMessageSize(): number {
    const sctpMax = this.pc?.sctp?.maxMessageSize;
    if (typeof sctpMax === 'number' && Number.isFinite(sctpMax) && sctpMax > 1024) {
      return Math.min(sctpMax, 65_536);
    }
    return 65_536;
  }

  private attachDataChannel(channel: RTCDataChannel): void {
    this.channel = channel;
    channel.binaryType = 'arraybuffer';
    channel.bufferedAmountLowThreshold = 512 * 1024;

    channel.onopen = () => {
      this.callbacks.onDataChannelOpen?.(channel);
      void this.detectTransportPath();
    };

    channel.onclose = () => {
      this.callbacks.onDataChannelClose?.();
    };

    channel.onmessage = (event) => {
      if (typeof event.data === 'string' || event.data instanceof ArrayBuffer) {
        this.callbacks.onDataChannelMessage?.(event.data);
      } else if (event.data instanceof Blob) {
        void event.data.arrayBuffer().then((buf) => {
          this.callbacks.onDataChannelMessage?.(buf);
        });
      }
    };
  }

  async createOffer(options?: RTCOfferOptions): Promise<RTCSessionDescriptionInit> {
    if (!this.pc) throw new DirectDropError('WEBRTC_NOT_READY', 'Peer connection is not initialized.');
    if (!this.channel || this.channel.readyState === 'closed') {
      this.createOfferDataChannel();
    }
    const offer = await this.pc.createOffer(options);
    await this.pc.setLocalDescription(offer);
    return offer;
  }

  async restartIceAndCreateOffer(): Promise<RTCSessionDescriptionInit> {
    if (!this.pc) throw new DirectDropError('WEBRTC_NOT_READY', 'Peer connection is not initialized.');
    if (this.pc.signalingState !== 'stable') {
      // Roll back stale pending offer before issuing a fresh ICE restart offer
      await this.pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
    }
    if (!this.channel || this.channel.readyState === 'closed') {
      this.createOfferDataChannel();
    }
    const offer = await this.pc.createOffer({ iceRestart: true });
    await this.pc.setLocalDescription(offer);
    return offer;
  }

  async handleOfferAndCreateAnswer(
    sdp: string,
    remoteCandidates: RTCIceCandidateInit[] = []
  ): Promise<RTCSessionDescriptionInit> {
    if (!this.pc) throw new DirectDropError('WEBRTC_NOT_READY', 'Peer connection is not initialized.');
    this.remoteDescriptionSet = false;
    await this.pc.setRemoteDescription({ type: 'offer', sdp });
    this.remoteDescriptionSet = true;
    for (const candidate of remoteCandidates) {
      if (candidate?.candidate) {
        await this.addIceCandidate(candidate);
      }
    }
    await this.flushCandidates();

    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    return answer;
  }

  getSignalingState(): RTCSignalingState | 'closed' {
    return this.pc ? this.pc.signalingState : 'closed';
  }

  async handleAnswer(sdp: string, remoteCandidates: RTCIceCandidateInit[] = []): Promise<boolean> {
    if (!this.pc) throw new DirectDropError('WEBRTC_NOT_READY', 'Peer connection is not initialized.');
    if (this.pc.signalingState !== 'have-local-offer') {
      // Ignore duplicate answer once already in 'stable' state
      if (this.pc.signalingState === 'stable' && this.remoteDescriptionSet) {
        return false;
      }
      throw new DirectDropError(
        'SIGNALING_WRONG_STATE',
        'This Offer session is no longer waiting for an Answer. Tap "Generate Local Offer" to start fresh.'
      );
    }
    await this.pc.setRemoteDescription({ type: 'answer', sdp });
    this.remoteDescriptionSet = true;
    for (const candidate of remoteCandidates) {
      if (candidate?.candidate) {
        await this.addIceCandidate(candidate);
      }
    }
    await this.flushCandidates();
    return true;
  }

  async addIceCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    if (!this.pc) return;
    if (!this.remoteDescriptionSet) {
      this.pendingCandidates.push(candidate);
      return;
    }
    try {
      await this.pc.addIceCandidate(candidate);
    } catch {
      // Ignore late or incompatible candidates
    }
  }

  private async flushCandidates(): Promise<void> {
    if (!this.pc) return;
    const queued = this.pendingCandidates.splice(0);
    for (const candidate of queued) {
      try {
        await this.pc.addIceCandidate(candidate);
      } catch {
        // Ignore stale candidates
      }
    }
  }

  /**
   * Waits for ICE gathering to finish (or times out) so offline bundles
   * contain both the SDP and all gathered local candidates in one block.
   */
  async gatherLocalBundle(timeoutMs: number = 4500): Promise<{ sdp: string; candidates: RTCIceCandidateInit[] }> {
    if (!this.pc) throw new DirectDropError('WEBRTC_NOT_READY', 'Peer connection is not initialized.');
    const pc = this.pc;

    if (pc.iceGatheringState !== 'complete') {
      await new Promise<void>((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          pc.removeEventListener('icegatheringstatechange', onState);
          resolve();
        };

        const timer = window.setTimeout(done, timeoutMs);
        const onState = () => {
          if (pc.iceGatheringState === 'complete') done();
        };

        this.iceGatherDoneWaiters.push(done);
        pc.addEventListener('icegatheringstatechange', onState);
      });
    }

    const sdp = pc.localDescription?.sdp;
    if (!sdp) {
      throw new DirectDropError('SDP_MISSING', 'Failed to generate local connection description.');
    }

    return {
      sdp,
      candidates: this.localCandidates.slice(0, 24),
    };
  }

  async gatherCompleteLocalDescription(timeoutMs: number = 4500): Promise<string> {
    const { sdp } = await this.gatherLocalBundle(timeoutMs);
    return sdp;
  }

  async detectTransportPath(): Promise<TransportPathType> {
    if (!this.pc || typeof this.pc.getStats !== 'function') return 'unknown';
    try {
      const stats = await this.pc.getStats();
      let selectedLocalType = '';
      let selectedRemoteType = '';

      stats.forEach((report) => {
        if (report.type === 'candidate-pair' && report.state === 'succeeded' && report.nominated) {
          const local = stats.get(report.localCandidateId) as { candidateType?: string } | undefined;
          const remote = stats.get(report.remoteCandidateId) as { candidateType?: string } | undefined;
          selectedLocalType = local?.candidateType ?? '';
          selectedRemoteType = remote?.candidateType ?? '';
        }
      });

      let path: TransportPathType = 'unknown';
      if (selectedLocalType === 'relay' || selectedRemoteType === 'relay') {
        path = 'turn-relayed';
      } else if (selectedLocalType === 'srflx' || selectedRemoteType === 'srflx' || selectedLocalType === 'prflx' || selectedRemoteType === 'prflx') {
        path = 'direct-srflx';
      } else if (selectedLocalType === 'host' && selectedRemoteType === 'host') {
        path = 'direct-local';
      }

      this.callbacks.onTransportPathChange?.(path);
      return path;
    } catch {
      return 'unknown';
    }
  }

  static encodeOfflineBundle(bundle: OfflineSdpBundle): string {
    const json = JSON.stringify(bundle);
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    const b64url = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `DD1.${b64url}`;
  }

  static decodeOfflineBundle(raw: string): OfflineSdpBundle {
    const trimmed = raw.trim();
    const compactIfPure = trimmed.startsWith('DD1.')
      ? trimmed.replace(/\s+/g, '')
      : trimmed;
    let jsonText = compactIfPure;

    // Extract DD1.<base64url> even if pasted inside extra message text
    const ddMatch = compactIfPure.match(/DD1\.([A-Za-z0-9_-]+)/);
    if (ddMatch) {
      try {
        const b64 = ddMatch[1].replace(/-/g, '+').replace(/_/g, '/');
        const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
        const binary = atob(padded);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
          bytes[i] = binary.charCodeAt(i);
        }
        jsonText = new TextDecoder().decode(bytes);
      } catch {
        throw new DirectDropError(
          'INVALID_SDP_BUNDLE',
          'That offline code looks cut off or damaged. Copy the full code again.'
        );
      }
    } else {
      // Backwards-compatible raw JSON parsing (fix curly quotes from mobile keyboards)
      const normalized = raw
        .trim()
        .replace(/[\u201C\u201D]/g, '"')
        .replace(/[\u2018\u2019]/g, "'");
      const firstBrace = normalized.indexOf('{');
      const lastBrace = normalized.lastIndexOf('}');
      jsonText =
        firstBrace !== -1 && lastBrace > firstBrace
          ? normalized.slice(firstBrace, lastBrace + 1)
          : normalized;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      throw new DirectDropError(
        'INVALID_SDP_BUNDLE',
        'Could not read that code. Make sure you copied the full DD1... code without cutting it off.'
      );
    }

    if (!parsed || typeof parsed !== 'object') {
      throw new DirectDropError('INVALID_SDP_BUNDLE', 'Invalid connection bundle format.');
    }

    const obj = parsed as Partial<OfflineSdpBundle>;
    if (
      obj.version !== 1 ||
      (obj.kind !== 'offer' && obj.kind !== 'answer') ||
      typeof obj.sessionId !== 'string' ||
      typeof obj.sdp !== 'string' ||
      obj.sdp.length < 16
    ) {
      throw new DirectDropError(
        'INVALID_SDP_BUNDLE',
        'Connection code is incomplete. Copy and paste the full code from the other device.'
      );
    }

    const candidates = Array.isArray(obj.candidates)
      ? obj.candidates.filter(
          (c): c is RTCIceCandidateInit =>
            Boolean(c && typeof c === 'object' && typeof c.candidate === 'string' && c.candidate.length > 0)
        )
      : [];

    return {
      version: 1,
      kind: obj.kind,
      sessionId: obj.sessionId,
      sdp: obj.sdp,
      candidates,
      peerLabel: typeof obj.peerLabel === 'string' ? obj.peerLabel.slice(0, 48) : 'Remote Device',
      createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
    };
  }

  close(): void {
    const waiters = this.iceGatherDoneWaiters.splice(0);
    for (const resolve of waiters) resolve();

    if (this.channel) {
      try {
        this.channel.onopen = null;
        this.channel.onclose = null;
        this.channel.onmessage = null;
        this.channel.close();
      } catch {
        // Ignore close errors
      }
      this.channel = null;
    }
    if (this.pc) {
      try {
        this.pc.onicecandidate = null;
        this.pc.onconnectionstatechange = null;
        this.pc.oniceconnectionstatechange = null;
        this.pc.ondatachannel = null;
        this.pc.close();
      } catch {
        // Ignore close errors
      }
      this.pc = null;
    }
    this.pendingCandidates = [];
    this.localCandidates = [];
    this.remoteDescriptionSet = false;
  }
}
