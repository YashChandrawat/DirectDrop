import { z } from 'zod';
import { DirectDropError } from '../../utils/errors';

const turnResponseSchema = z.object({
  iceServers: z.array(
    z.object({
      urls: z.union([z.string(), z.array(z.string())]),
      username: z.string().optional(),
      credential: z.string().optional(),
    })
  ),
  expiresAt: z.number(),
});

export interface CreatedSession {
  sessionId: string;
  pairingCode: string;
  hostPeerId: string;
  hostAuthToken: string;
  expiresAt: number;
}

export interface JoinedSession {
  sessionId: string;
  guestPeerId: string;
  guestAuthToken: string;
  hostPeerId: string;
  expiresAt: number;
}

export type ServerSignalMessage =
  | {
      type: 'auth-ok';
      sessionId: string;
      peerId: string;
      role: 'host' | 'guest';
      remotePeerId: string | null;
      remoteConnected: boolean;
    }
  | { type: 'peer-joined'; peerId: string; role: 'host' | 'guest' }
  | { type: 'peer-disconnected'; peerId: string }
  | { type: 'offer'; fromPeerId: string; sdp: string }
  | { type: 'answer'; fromPeerId: string; sdp: string }
  | { type: 'ice-candidate'; fromPeerId: string; candidate: RTCIceCandidateInit }
  | { type: 'connection-request'; fromPeerId: string }
  | { type: 'connection-reject'; fromPeerId: string }
  | { type: 'reconnect-request'; fromPeerId: string }
  | { type: 'terminate'; fromPeerId: string }
  | { type: 'pong'; ts: number }
  | { type: 'error'; code: string; message: string };

function getHttpBaseUrl(): string {
  const override = import.meta.env.VITE_SIGNALING_HTTP_URL as string | undefined;
  if (override && override.trim().length > 0) {
    return override.replace(/\/+$/, '');
  }
  return '';
}

function getWsUrl(): string {
  const override = import.meta.env.VITE_SIGNALING_WS_URL as string | undefined;
  if (override && override.trim().length > 0) {
    return override;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export class SignalingService {
  private socket: WebSocket | null = null;
  private keepaliveTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempt = 0;
  private manualDisconnect = false;
  private activeAuth: { sessionId: string; peerId: string; authToken: string } | null = null;
  private hasConnectedOnce = false;
  private connecting = false;
  private listeners = new Set<(msg: ServerSignalMessage) => void>();
  private closeListeners = new Set<(reason: string) => void>();
  private reconnectListeners = new Set<() => void>();

  async createSession(): Promise<CreatedSession> {
    let res: Response;
    try {
      res = await fetch(`${getHttpBaseUrl()}/api/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
    } catch (err) {
      throw new DirectDropError('SIGNALING_UNREACHABLE', 'Could not reach the signaling server.', err);
    }

    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      throw new DirectDropError(
        body.error ?? 'SESSION_CREATE_FAILED',
        body.message ?? 'Unable to create pairing session.'
      );
    }

    return (await res.json()) as CreatedSession;
  }

  async joinSession(pairingCode: string, sessionId?: string): Promise<JoinedSession> {
    let res: Response;
    try {
      res = await fetch(`${getHttpBaseUrl()}/api/sessions/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sessionId ? { sessionId, pairingCode } : { pairingCode }),
      });
    } catch (err) {
      throw new DirectDropError('SIGNALING_UNREACHABLE', 'Could not reach the signaling server.', err);
    }

    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      throw new DirectDropError(
        body.error ?? 'JOIN_FAILED',
        body.message ?? 'Unable to join session.'
      );
    }

    return (await res.json()) as JoinedSession;
  }

  async fetchIceServers(params: {
    sessionId: string;
    peerId: string;
    authToken: string;
  }): Promise<RTCIceServer[]> {
    const res = await fetch(`${getHttpBaseUrl()}/api/turn-credentials`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });

    if (!res.ok) {
      throw new DirectDropError('TURN_FETCH_FAILED', 'Unable to retrieve ICE server configuration.');
    }

    const parsed = turnResponseSchema.safeParse(await res.json());
    if (!parsed.success) {
      throw new DirectDropError('TURN_INVALID_RESPONSE', 'Received invalid ICE server response.');
    }
    return parsed.data.iceServers as RTCIceServer[];
  }

  isOpen(): boolean {
    return this.socket !== null && this.socket.readyState === WebSocket.OPEN;
  }

  connect(params: { sessionId: string; peerId: string; authToken: string }): Promise<void> {
    this.disconnect();
    this.manualDisconnect = false;
    this.activeAuth = params;
    this.hasConnectedOnce = false;
    this.reconnectAttempt = 0;
    return this.openSocket(params, false);
  }

  reconnectNow(): void {
    if (this.manualDisconnect || !this.activeAuth) return;
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
      // Send a quick ping to confirm the socket is still responsive after mobile app wake
      if (this.socket.readyState === WebSocket.OPEN) {
        this.send({ type: 'ping' });
      }
      return;
    }
    this.clearReconnectTimer();
    this.reconnectAttempt = 0;
    void this.openSocket(this.activeAuth, true).catch(() => {});
  }

  private openSocket(
    params: { sessionId: string; peerId: string; authToken: string },
    isReconnect: boolean
  ): Promise<void> {
    if (this.connecting) {
      return Promise.resolve();
    }
    this.connecting = true;

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      let fatalAuthError = false;
      const ws = new WebSocket(getWsUrl());
      this.socket = ws;

      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          this.connecting = false;
          try {
            ws.close();
          } catch {
            // Ignore timeout close error
          }
          reject(new DirectDropError('SIGNALING_UNREACHABLE', 'Signaling connection timed out.'));
        }
      }, 10_000);

      ws.addEventListener('open', () => {
        ws.send(
          JSON.stringify({
            type: 'auth',
            sessionId: params.sessionId,
            peerId: params.peerId,
            authToken: params.authToken,
          })
        );
      });

      ws.addEventListener('message', (event) => {
        let parsed: ServerSignalMessage;
        try {
          parsed = JSON.parse(String(event.data)) as ServerSignalMessage;
        } catch {
          return;
        }

        if (!settled && parsed.type === 'auth-ok') {
          settled = true;
          this.connecting = false;
          this.reconnectAttempt = 0;
          window.clearTimeout(timer);
          this.startKeepalive();
          const fireReconnect = isReconnect || this.hasConnectedOnce;
          this.hasConnectedOnce = true;
          resolve();
          if (fireReconnect) {
            for (const listener of this.reconnectListeners) {
              listener();
            }
          }
        } else if (!settled && parsed.type === 'error') {
          settled = true;
          this.connecting = false;
          window.clearTimeout(timer);
          if (parsed.code === 'AUTH_FAILED' || parsed.code === 'SESSION_EXPIRED') {
            fatalAuthError = true;
            this.activeAuth = null;
          }
          reject(new DirectDropError(parsed.code, parsed.message));
        }

        for (const listener of this.listeners) {
          listener(parsed);
        }
      });

      ws.addEventListener('error', () => {
        if (!settled) {
          settled = true;
          this.connecting = false;
          window.clearTimeout(timer);
          reject(new DirectDropError('SIGNALING_UNREACHABLE', 'WebSocket signaling connection failed.'));
        }
      });

      ws.addEventListener('close', (event) => {
        this.stopKeepalive();
        if (this.socket === ws) {
          this.socket = null;
          this.connecting = false;
        }
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          reject(new DirectDropError('SIGNALING_CLOSED', event.reason || 'Signaling channel closed.'));
        }
        for (const listener of this.closeListeners) {
          listener(event.reason || 'closed');
        }
        // Automatically reconnect after transient network drops / mobile tab switches
        const fatalCloseCode = event.code === 4003 || event.code === 4004 || event.code === 1000;
        if (!this.manualDisconnect && !fatalAuthError && !fatalCloseCode && this.activeAuth) {
          this.scheduleReconnect();
        }
      });
    });
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null || this.manualDisconnect || !this.activeAuth) return;
    const delayMs = Math.min(10_000, 1000 * Math.pow(1.6, this.reconnectAttempt));
    this.reconnectAttempt = Math.min(this.reconnectAttempt + 1, 8);
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.manualDisconnect || !this.activeAuth) return;
      if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
        return;
      }
      void this.openSocket(this.activeAuth, true).catch(() => {
        this.scheduleReconnect();
      });
    }, delayMs);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  send(payload: Record<string, unknown>): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return;
    }
    this.socket.send(JSON.stringify(payload));
  }

  sendTerminate(): void {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type: 'terminate' }));
    }
  }

  onMessage(listener: (msg: ServerSignalMessage) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onClose(listener: (reason: string) => void): () => void {
    this.closeListeners.add(listener);
    return () => this.closeListeners.delete(listener);
  }

  onReconnect(listener: () => void): () => void {
    this.reconnectListeners.add(listener);
    return () => this.reconnectListeners.delete(listener);
  }

  private startKeepalive(): void {
    this.stopKeepalive();
    this.keepaliveTimer = window.setInterval(() => {
      this.send({ type: 'ping' });
    }, 15_000);
  }

  private stopKeepalive(): void {
    if (this.keepaliveTimer !== null) {
      window.clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
  }

  disconnect(): void {
    this.manualDisconnect = true;
    this.activeAuth = null;
    this.hasConnectedOnce = false;
    this.connecting = false;
    this.clearReconnectTimer();
    this.stopKeepalive();
    if (this.socket) {
      const ws = this.socket;
      this.socket = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close(1000, 'Client disconnect');
      }
    }
  }
}
