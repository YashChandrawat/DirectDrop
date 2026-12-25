import { create } from 'zustand';
import { ConnectionManager } from '../services/connection/ConnectionManager';
import { ConnectionStateMachine } from '../services/connection/ConnectionStateMachine';
import { getDefaultRemoteRtcConfig, getOfflineLocalRtcConfig } from '../services/connection/IceConfig';
import { SignalingService } from '../services/connection/SignalingService';
import { EncryptionService } from '../services/encryption/EncryptionService';
import { TransferEngine } from '../services/transfer/TransferEngine';
import type {
  ActivePeerInfo,
  ConnectionMachineState,
  ConnectionMode,
  IncomingTransferOffer,
  LiveTransferMetrics,
  ReceivedFileArtifact,
  TransportPathType,
} from '../types';
import { toUserFacingError } from '../utils/errors';
import { useAppStore } from './useAppStore';
import { useHistoryStore } from './useHistoryStore';
import { useToastStore } from './useToastStore';
import { useTransferStore } from './useTransferStore';

const INITIAL_METRICS: LiveTransferMetrics = {
  transferId: null,
  direction: null,
  currentFileName: '',
  currentFileIndex: 0,
  totalFiles: 0,
  transferredBytes: 0,
  totalBytes: 0,
  progressPercent: 0,
  speedBytesPerSec: 0,
  etaSeconds: null,
  statusText: '',
};

interface SessionState {
  machineState: ConnectionMachineState;
  mode: ConnectionMode;
  role: 'host' | 'guest' | null;
  sessionId: string | null;
  pairingCode: string | null;
  pairingExpiresAt: number | null;
  qrPayload: string | null;
  offlineOfferJson: string | null;
  offlineAnswerJson: string | null;
  offlineCandidateCount: number | null;
  offlineUseStunAssist: boolean;
  activePeer: ActivePeerInfo | null;
  lastError: string | null;
  incomingOffer: IncomingTransferOffer | null;
  receivedFiles: ReceivedFileArtifact[];
  liveMetrics: LiveTransferMetrics;
  isPaused: boolean;
  remoteSasConfirmed: boolean | null;

  // Remote WS signaling actions
  startRemoteHostSession: () => Promise<void>;
  joinRemoteSession: (pairingCode: string, sessionId?: string) => Promise<void>;

  // Offline Local Wi-Fi / Mobile Hotspot SDP exchange actions
  setOfflineUseStunAssist: (enabled: boolean) => void;
  createOfflineOffer: (mode: ConnectionMode) => Promise<string>;
  acceptOfflineOfferCreateAnswer: (mode: ConnectionMode, offerJson: string) => Promise<string>;
  applyOfflineAnswer: (answerJson: string) => Promise<void>;

  // Verification & Transfer actions
  confirmSasFingerprint: (verified: boolean) => Promise<void>;
  sendStagedFiles: () => Promise<void>;
  acceptIncomingOffer: () => Promise<void>;
  rejectIncomingOffer: () => Promise<void>;
  pauseTransfer: () => Promise<void>;
  resumeTransfer: () => Promise<void>;
  cancelTransfer: () => Promise<void>;
  removeReceivedArtifact: (fileId: string) => void;
  clearReceivedArtifacts: () => void;
  disconnectSession: (silent?: boolean) => void;
}

const stateMachine = new ConnectionStateMachine();
const signaling = new SignalingService();
const encryption = new EncryptionService();

let connectionManager: ConnectionManager | null = null;
let transferEngine: TransferEngine | null = null;
let unsubSignalMsg: (() => void) | null = null;
let unsubSignalClose: (() => void) | null = null;
let currentAuth: { sessionId: string; peerId: string; authToken: string } | null = null;
let offerSentForSessionId: string | null = null;
let offlineWatchdogTimer: number | null = null;

function clearOfflineWatchdog() {
  if (offlineWatchdogTimer !== null) {
    window.clearTimeout(offlineWatchdogTimer);
    offlineWatchdogTimer = null;
  }
}

function notify(type: 'info' | 'success' | 'warning' | 'error', title: string, description?: string) {
  const { transferNotifications } = useAppStore.getState().settings;
  if (type === 'error' || transferNotifications) {
    useToastStore.getState().push({ type, title, description });
  }
}

export const useSessionStore = create<SessionState>((set, get) => {
  stateMachine.subscribe((next) => {
    set({ machineState: next });
  });

  const setupPeerPipeline = (role: 'host' | 'guest', sessionId: string, mode: ConnectionMode) => {
    transferEngine?.detachChannel();
    connectionManager?.close();
    // Pre-initialize ECDH keys before DataChannel opens so hello exchange never races
    void encryption.initialize(role, sessionId).catch(() => {});

    transferEngine = new TransferEngine(
      encryption,
      {
      onPeerHello: (peerLabel, fingerprint) => {
        clearOfflineWatchdog();
        set((state) => ({
          lastError: null,
          activePeer: {
            peerId: state.activePeer?.peerId ?? `peer_${role === 'host' ? 'guest' : 'host'}`,
            label: peerLabel,
            role: role === 'host' ? 'guest' : 'host',
            mode,
            transportPath: state.activePeer?.transportPath ?? 'unknown',
            fingerprint,
            fingerprintVerified: false,
            connectedAt: new Date().toISOString(),
          },
        }));
        stateMachine.transition('connected');
        useAppStore.getState().setPairingModalOpen(false);
        notify('success', 'Encrypted peer tunnel ready', `Connected to ${peerLabel}`);
      },
      onSasConfirm: (verified) => {
        set({ remoteSasConfirmed: verified });
        if (!verified) {
          notify('warning', 'Peer rejected fingerprint', 'Disconnecting session for safety.');
          get().disconnectSession(true);
        }
      },
      onIncomingOffer: (offer) => {
        set({ incomingOffer: offer });
        const { requireManualAccept, requireSasVerification } = useAppStore.getState().settings;
        const peer = get().activePeer;
        if (!requireManualAccept && (!requireSasVerification || peer?.fingerprintVerified)) {
          void get().acceptIncomingOffer();
        } else {
          useAppStore.getState().setActivePage('receive');
          notify('info', 'Incoming encrypted transfer', `${offer.files.length} file(s) ready to review.`);
        }
      },
      onProgress: (metrics) => {
        set({ liveMetrics: metrics });
        if (metrics.progressPercent >= 100 && metrics.statusText.toLowerCase().includes('verifying')) {
          stateMachine.transition('verifying');
        } else if (!get().isPaused) {
          stateMachine.transition('transferring');
        }
      },
      onFileSent: (file, sha256, durationSeconds, verified) => {
        useHistoryStore.getState().addRecord({
          fileName: file.name,
          sizeBytes: file.sizeBytes,
          mimeType: file.mimeType,
          category: file.category,
          direction: 'sent',
          status: verified ? 'completed' : 'failed',
          peerLabel: get().activePeer?.label ?? 'Peer Device',
          mode: get().mode,
          sha256,
          verified,
          durationSeconds,
          completedAt: new Date().toISOString(),
          errorMessage: verified ? undefined : 'SHA-256 verification failed on peer.',
        });
      },
      onFileReceived: (artifact, durationSeconds) => {
        set((state) => ({
          receivedFiles: [artifact, ...state.receivedFiles],
        }));
        useHistoryStore.getState().addRecord({
          fileName: artifact.name,
          sizeBytes: artifact.sizeBytes,
          mimeType: artifact.mimeType,
          category: artifact.category,
          direction: 'received',
          status: 'completed',
          peerLabel: get().activePeer?.label ?? 'Peer Device',
          mode: get().mode,
          sha256: artifact.sha256,
          verified: artifact.verified,
          durationSeconds,
          completedAt: artifact.receivedAt,
        });
      },
      onTransferComplete: (direction) => {
        stateMachine.transition('completed');
        set({
          incomingOffer: null,
          isPaused: false,
          liveMetrics: {
            ...get().liveMetrics,
            progressPercent: 100,
            etaSeconds: 0,
            statusText:
              direction === 'sent'
                ? 'Sent and SHA-256 verified by peer'
                : 'Received and SHA-256 verified',
          },
        });
        if (direction === 'sent' && useAppStore.getState().settings.autoClearStagedAfterSend) {
          useTransferStore.getState().clearFiles();
        }
        notify(
          'success',
          direction === 'sent' ? 'Transfer complete' : 'Files verified & ready',
          direction === 'sent'
            ? 'All files passed SHA-256 verification on the recipient.'
            : 'Click Download to save your verified files.'
        );
        window.setTimeout(() => {
          if (stateMachine.getState() === 'completed' && get().activePeer) {
            stateMachine.transition('connected');
          }
        }, 2000);
      },
      onTransferPaused: (paused) => {
        set({ isPaused: paused });
        stateMachine.transition(paused ? 'paused' : 'transferring');
      },
      onTransferCancelled: () => {
        set({
          incomingOffer: null,
          isPaused: false,
          liveMetrics: { ...INITIAL_METRICS, statusText: 'Transfer cancelled' },
        });
        stateMachine.transition('cancelled');
        notify('warning', 'Transfer cancelled');
        window.setTimeout(() => {
          if (stateMachine.getState() === 'cancelled' && get().activePeer) {
            stateMachine.transition('connected');
          }
        }, 1200);
      },
      onTransferError: (err) => {
        set({ lastError: err.userMessage });
        notify('error', 'Transfer error', err.userMessage);
      },
      },
      () => connectionManager?.getMaxSafeMessageSize() ?? 65_536
    );

    connectionManager = new ConnectionManager({
      onIceCandidate: (candidate) => {
        if (mode === 'remote') {
          signaling.send({ type: 'ice-candidate', candidate });
        }
      },
      onDataChannelOpen: async (channel) => {
        transferEngine?.attachChannel(channel);
        try {
          const pubKeyB64 = await encryption.initialize(role, sessionId);
          await transferEngine?.sendHello(useAppStore.getState().localDeviceLabel, pubKeyB64);
        } catch (err) {
          const userErr = toUserFacingError(err);
          set({ lastError: userErr.userMessage });
          stateMachine.transition('failed');
          notify('error', 'Encryption error', userErr.userMessage);
        }
      },
      onDataChannelClose: () => {
        transferEngine?.detachChannel();
        if (get().activePeer) {
          set({ activePeer: null, incomingOffer: null, isPaused: false });
          stateMachine.transition('disconnected');
          notify('info', 'Peer disconnected');
        }
      },
      onDataChannelMessage: (data) => {
        void transferEngine?.handleRawMessage(data);
      },
      onConnectionStateChange: (pcState) => {
        if (pcState === 'connecting') {
          stateMachine.transition('connecting');
        } else if (pcState === 'failed') {
          set({ lastError: 'Direct peer-to-peer connection failed. A TURN relay may be required on this network.' });
          stateMachine.transition('failed');
          notify('error', 'Connection failed', 'Strict NAT/firewall blocked direct peer connection.');
        } else if (pcState === 'disconnected' || pcState === 'closed') {
          if (get().activePeer) {
            set({ activePeer: null, incomingOffer: null, isPaused: false });
            stateMachine.transition('disconnected');
          }
        }
      },
      onTransportPathChange: (path: TransportPathType) => {
        set((state) =>
          state.activePeer ? { activePeer: { ...state.activePeer, transportPath: path } } : {}
        );
      },
    });
  };

  const cleanupSignalingListeners = () => {
    unsubSignalMsg?.();
    unsubSignalMsg = null;
    unsubSignalClose?.();
    unsubSignalClose = null;
  };

  const attachRemoteSignalingListeners = (role: 'host' | 'guest') => {
    cleanupSignalingListeners();

    unsubSignalMsg = signaling.onMessage(async (msg) => {
      try {
        if (msg.type === 'peer-joined' && role === 'host') {
          const sid = currentAuth?.sessionId ?? get().sessionId;
          if (!sid || offerSentForSessionId === sid) return;
          offerSentForSessionId = sid;
          stateMachine.transition('negotiating');
          if (!connectionManager) return;
          const offer = await connectionManager.createOffer();
          if (offer.sdp) {
            signaling.send({ type: 'offer', sdp: offer.sdp });
          }
        } else if (msg.type === 'offer' && role === 'guest') {
          stateMachine.transition('negotiating');
          if (!connectionManager) return;
          const answer = await connectionManager.handleOfferAndCreateAnswer(msg.sdp);
          if (answer.sdp) {
            signaling.send({ type: 'answer', sdp: answer.sdp });
          }
        } else if (msg.type === 'answer' && role === 'host') {
          if (!connectionManager) return;
          await connectionManager.handleAnswer(msg.sdp);
          stateMachine.transition('connecting');
        } else if (msg.type === 'ice-candidate') {
          await connectionManager?.addIceCandidate(msg.candidate);
        } else if (msg.type === 'peer-disconnected' || msg.type === 'terminate') {
          if (get().activePeer || stateMachine.getState() === 'negotiating') {
            get().disconnectSession(true);
            notify('info', 'Peer disconnected', 'The remote session ended.');
          }
        } else if (msg.type === 'error') {
          set({ lastError: msg.message });
          notify('error', 'Signaling error', msg.message);
        }
      } catch (err) {
        const userErr = toUserFacingError(err);
        set({ lastError: userErr.userMessage });
        stateMachine.transition('failed');
        notify('error', 'Negotiation failed', userErr.userMessage);
      }
    });

    unsubSignalClose = signaling.onClose(() => {
      // Keep active direct P2P DataChannel alive even if signaling WS drops after connect
      if (!get().activePeer && stateMachine.getState() !== 'idle') {
        stateMachine.transition('disconnected');
      }
    });
  };

  return {
    machineState: 'idle',
    mode: useAppStore.getState().selectedMode,
    role: null,
    sessionId: null,
    pairingCode: null,
    pairingExpiresAt: null,
    qrPayload: null,
    offlineOfferJson: null,
    offlineAnswerJson: null,
    offlineCandidateCount: null,
    offlineUseStunAssist: false,
    activePeer: null,
    lastError: null,
    incomingOffer: null,
    receivedFiles: [],
    liveMetrics: { ...INITIAL_METRICS },
    isPaused: false,
    remoteSasConfirmed: null,

    startRemoteHostSession: async () => {
      get().disconnectSession(true);
      set({ mode: 'remote', role: 'host', lastError: null, remoteSasConfirmed: null });
      stateMachine.transition('initializing');

      try {
        const created = await signaling.createSession();
        currentAuth = {
          sessionId: created.sessionId,
          peerId: created.hostPeerId,
          authToken: created.hostAuthToken,
        };

        let iceServers: RTCIceServer[] = getDefaultRemoteRtcConfig().iceServers ?? [];
        try {
          iceServers = await signaling.fetchIceServers(currentAuth);
        } catch {
          // Fallback to default public STUN if TURN endpoint unavailable
        }

        setupPeerPipeline('host', created.sessionId, 'remote');
        connectionManager!.initialize({ iceServers, iceCandidatePoolSize: 2 });
        connectionManager!.createOfferDataChannel();
        attachRemoteSignalingListeners('host');

        await signaling.connect(currentAuth);

        const qrPayload = JSON.stringify({
          app: 'directdrop',
          v: 1,
          sessionId: created.sessionId,
          pairingCode: created.pairingCode,
        });

        set({
          sessionId: created.sessionId,
          pairingCode: created.pairingCode,
          pairingExpiresAt: created.expiresAt,
          qrPayload,
        });
        stateMachine.transition('waiting_for_peer');
      } catch (err) {
        const userErr = toUserFacingError(err);
        set({ lastError: userErr.userMessage });
        stateMachine.transition('failed');
        notify('error', 'Could not start session', userErr.userMessage);
      }
    },

    joinRemoteSession: async (pairingCode, sessionId) => {
      const cleaned = pairingCode.replace(/\D/g, '').slice(0, 6);
      if (cleaned.length !== 6) {
        set({ lastError: 'Enter all 6 digits of the pairing code.' });
        return;
      }

      get().disconnectSession(true);
      set({ mode: 'remote', role: 'guest', lastError: null, remoteSasConfirmed: null });
      stateMachine.transition('pairing');

      try {
        const joined = await signaling.joinSession(cleaned, sessionId);
        currentAuth = {
          sessionId: joined.sessionId,
          peerId: joined.guestPeerId,
          authToken: joined.guestAuthToken,
        };

        let iceServers: RTCIceServer[] = getDefaultRemoteRtcConfig().iceServers ?? [];
        try {
          iceServers = await signaling.fetchIceServers(currentAuth);
        } catch {
          // Fallback to default STUN
        }

        setupPeerPipeline('guest', joined.sessionId, 'remote');
        connectionManager!.initialize({ iceServers, iceCandidatePoolSize: 2 });
        attachRemoteSignalingListeners('guest');

        await signaling.connect(currentAuth);

        set({
          sessionId: joined.sessionId,
          pairingCode: cleaned,
          pairingExpiresAt: joined.expiresAt,
        });
        stateMachine.transition('negotiating');
      } catch (err) {
        const userErr = toUserFacingError(err);
        set({ lastError: userErr.userMessage });
        stateMachine.transition('failed');
        notify('error', 'Could not join session', userErr.userMessage);
      }
    },

    setOfflineUseStunAssist: (enabled) => set({ offlineUseStunAssist: enabled }),

    createOfflineOffer: async (mode) => {
      const useStun = get().offlineUseStunAssist;
      get().disconnectSession(true);
      const sessionId = `lan_${crypto.randomUUID().slice(0, 12)}`;
      set({
        mode,
        role: 'host',
        sessionId,
        lastError: null,
        offlineAnswerJson: null,
        offlineCandidateCount: null,
        remoteSasConfirmed: null,
      });
      stateMachine.transition('initializing');

      try {
        setupPeerPipeline('host', sessionId, mode);
        connectionManager!.initialize(useStun ? getDefaultRemoteRtcConfig() : getOfflineLocalRtcConfig());
        connectionManager!.createOfferDataChannel();
        await connectionManager!.createOffer();
        const { sdp, candidates } = await connectionManager!.gatherLocalBundle(4500);
        const bundle = ConnectionManager.encodeOfflineBundle({
          version: 1,
          kind: 'offer',
          sessionId,
          sdp,
          candidates,
          peerLabel: useAppStore.getState().localDeviceLabel,
          createdAt: Date.now(),
        });
        set({
          offlineOfferJson: bundle,
          offlineCandidateCount: candidates.length,
          lastError:
            candidates.length === 0
              ? 'No local network address was detected. Check that Wi-Fi or Hotspot is turned on, or turn on STUN assist below.'
              : null,
        });
        stateMachine.transition('waiting_for_peer');
        return bundle;
      } catch (err) {
        const userErr = toUserFacingError(err);
        set({ lastError: userErr.userMessage });
        stateMachine.transition('failed');
        notify('error', 'Failed to create local offer', userErr.userMessage);
        throw userErr;
      }
    },

    acceptOfflineOfferCreateAnswer: async (mode, offerJson) => {
      const useStun = get().offlineUseStunAssist;
      get().disconnectSession(true);
      set({
        mode,
        role: 'guest',
        lastError: null,
        offlineCandidateCount: null,
        remoteSasConfirmed: null,
      });
      stateMachine.transition('negotiating');

      try {
        const offerBundle = ConnectionManager.decodeOfflineBundle(offerJson);
        if (offerBundle.kind !== 'offer') {
          throw new Error('You pasted an Answer code. Ask the Host for their Step 1 Offer code.');
        }
        set({ sessionId: offerBundle.sessionId, offlineOfferJson: offerJson });
        setupPeerPipeline('guest', offerBundle.sessionId, mode);
        connectionManager!.initialize(useStun ? getDefaultRemoteRtcConfig() : getOfflineLocalRtcConfig());
        await connectionManager!.handleOfferAndCreateAnswer(offerBundle.sdp, offerBundle.candidates ?? []);
        const { sdp: answerSdp, candidates } = await connectionManager!.gatherLocalBundle(4500);
        const answerBundle = ConnectionManager.encodeOfflineBundle({
          version: 1,
          kind: 'answer',
          sessionId: offerBundle.sessionId,
          sdp: answerSdp,
          candidates,
          peerLabel: useAppStore.getState().localDeviceLabel,
          createdAt: Date.now(),
        });
        set({
          offlineAnswerJson: answerBundle,
          offlineCandidateCount: candidates.length,
          lastError:
            candidates.length === 0
              ? 'No local network address was detected. Make sure both devices are on the same Wi-Fi/Hotspot, or turn on STUN assist below.'
              : null,
        });
        stateMachine.transition('connecting');
        return answerBundle;
      } catch (err) {
        const userErr = toUserFacingError(err);
        set({ lastError: userErr.userMessage });
        stateMachine.transition('failed');
        notify('error', 'Invalid offer code', userErr.userMessage);
        throw userErr;
      }
    },

    applyOfflineAnswer: async (answerJson) => {
      set({ lastError: null });
      clearOfflineWatchdog();
      try {
        const answerBundle = ConnectionManager.decodeOfflineBundle(answerJson);
        if (answerBundle.kind !== 'answer') {
          throw new Error('You pasted an Offer code. Paste the Guest\'s Answer code here instead.');
        }
        if (!connectionManager || get().role !== 'host') {
          throw new Error('Tap "Generate Local Offer" first before pasting the Answer code.');
        }
        if (get().sessionId && answerBundle.sessionId !== get().sessionId) {
          throw new Error('This Answer code belongs to an older session. Generate a new Offer and Answer together.');
        }

        const sigState = connectionManager.getSignalingState();
        if (sigState === 'stable') {
          if (get().offlineAnswerJson === answerJson.trim()) {
            stateMachine.transition('connecting');
            notify('info', 'Already connecting', 'Waiting for the other device to finish connecting.');
            return;
          }
          throw new Error('This session already finished or reset. Tap "Generate Local Offer" to start a fresh pair.');
        }

        set({ offlineAnswerJson: answerJson.trim() });
        const applied = await connectionManager.handleAnswer(answerBundle.sdp, answerBundle.candidates ?? []);
        if (!applied) {
          notify('info', 'Already connecting', 'Waiting for the other device to finish connecting.');
          return;
        }
        stateMachine.transition('connecting');

        offlineWatchdogTimer = window.setTimeout(() => {
          if (!get().activePeer && stateMachine.getState() === 'connecting') {
            set({
              lastError:
                'Still waiting to connect. Some phone hotspots block device-to-device traffic, or browsers hide local IPs. Try turning on "STUN assist" and generate new codes, or switch to Remote Code.',
            });
          }
        }, 12_000);
      } catch (err) {
        const userErr = toUserFacingError(err);
        set({ lastError: userErr.userMessage });
        if (!connectionManager) {
          stateMachine.transition('failed');
        }
        notify('error', 'Could not apply Answer code', userErr.userMessage);
      }
    },

    confirmSasFingerprint: async (verified) => {
      set((state) =>
        state.activePeer
          ? { activePeer: { ...state.activePeer, fingerprintVerified: verified } }
          : {}
      );
      await transferEngine?.sendSasConfirm(verified).catch(() => {});
      if (verified) {
        notify('success', 'Fingerprint verified', 'This peer connection is marked trusted.');
      } else {
        notify('warning', 'Session terminated', 'Fingerprint mismatch rejected.');
        get().disconnectSession(true);
      }
    },

    sendStagedFiles: async () => {
      const files = useTransferStore.getState().stagedFiles;
      if (files.length === 0) {
        notify('warning', 'No files selected', 'Add at least one file or folder first.');
        return;
      }
      const peer = get().activePeer;
      if (!peer) {
        useAppStore.getState().setPairingModalOpen(true);
        notify('info', 'Pair a device first', 'Connect to a receiving device before sending.');
        return;
      }
      const { requireSasVerification, chunkSizeBytes } = useAppStore.getState().settings;
      if (requireSasVerification && !peer.fingerprintVerified) {
        notify('warning', 'Verify fingerprint first', 'Confirm matching security codes before transferring.');
        useAppStore.getState().setActivePage('devices');
        return;
      }

      set({ lastError: null, isPaused: false });
      try {
        await transferEngine?.sendFiles(files, chunkSizeBytes);
      } catch (err) {
        const userErr = toUserFacingError(err);
        if (userErr.code === 'TRANSFER_CANCELLED') return;
        set({ lastError: userErr.userMessage });
        stateMachine.transition('connected');
        notify('error', 'Transfer failed', userErr.userMessage);
      }
    },

    acceptIncomingOffer: async () => {
      const offer = get().incomingOffer;
      if (!offer || !transferEngine) return;
      stateMachine.transition('transferring');
      await transferEngine.acceptIncomingOffer(offer.transferId);
    },

    rejectIncomingOffer: async () => {
      const offer = get().incomingOffer;
      if (!offer || !transferEngine) return;
      await transferEngine.rejectIncomingOffer(offer.transferId);
      set({ incomingOffer: null });
      notify('info', 'Transfer declined');
    },

    pauseTransfer: async () => {
      await transferEngine?.pause();
    },

    resumeTransfer: async () => {
      await transferEngine?.resume();
    },

    cancelTransfer: async () => {
      await transferEngine?.cancel();
    },

    removeReceivedArtifact: (fileId) => {
      set((state) => {
        const target = state.receivedFiles.find((f) => f.fileId === fileId);
        if (target?.cleanup) target.cleanup();
        else if (target?.downloadUrl) URL.revokeObjectURL(target.downloadUrl);
        return { receivedFiles: state.receivedFiles.filter((f) => f.fileId !== fileId) };
      });
    },

    clearReceivedArtifacts: () => {
      for (const item of get().receivedFiles) {
        if (item.cleanup) item.cleanup();
        else if (item.downloadUrl) URL.revokeObjectURL(item.downloadUrl);
      }
      set({ receivedFiles: [] });
    },

    disconnectSession: (silent = false) => {
      clearOfflineWatchdog();
      cleanupSignalingListeners();
      signaling.sendTerminate();
      signaling.disconnect();
      transferEngine?.detachChannel();
      transferEngine = null;
      connectionManager?.close();
      connectionManager = null;
      encryption.reset();
      currentAuth = null;
      offerSentForSessionId = null;

      set({
        role: null,
        sessionId: null,
        pairingCode: null,
        pairingExpiresAt: null,
        qrPayload: null,
        offlineOfferJson: null,
        offlineAnswerJson: null,
        offlineCandidateCount: null,
        activePeer: null,
        incomingOffer: null,
        isPaused: false,
        remoteSasConfirmed: null,
        liveMetrics: { ...INITIAL_METRICS },
      });
      stateMachine.reset();
      if (!silent) {
        notify('info', 'Session closed', 'Temporary pairing keys cleared from memory.');
      }
    },
  };
});
