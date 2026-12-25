import crypto from 'node:crypto';

export type PeerRole = 'host' | 'guest';

export interface SessionPeer {
  peerId: string;
  role: PeerRole;
  authTokenHash: string;
  connected: boolean;
  joinedAt: number;
}

export interface SignalingSession {
  sessionId: string;
  pairingCodeHash: string;
  createdAt: number;
  expiresAt: number;
  failedJoinAttempts: number;
  locked: boolean;
  host: SessionPeer;
  guest: SessionPeer | null;
}

export interface CreateSessionResult {
  sessionId: string;
  pairingCode: string;
  hostPeerId: string;
  hostAuthToken: string;
  expiresAt: number;
}

export interface JoinSessionResult {
  sessionId: string;
  guestPeerId: string;
  guestAuthToken: string;
  hostPeerId: string;
  expiresAt: number;
}

export interface ISessionStore {
  createSession(ttlMs: number): Promise<CreateSessionResult>;
  joinWithPairingCode(sessionId: string, pairingCode: string): Promise<JoinSessionResult>;
  joinByCodeOnly(pairingCode: string): Promise<JoinSessionResult>;
  verifyPeerToken(sessionId: string, peerId: string, authToken: string): Promise<SessionPeer | null>;
  getSession(sessionId: string): Promise<SignalingSession | null>;
  setPeerConnected(sessionId: string, peerId: string, connected: boolean): Promise<void>;
  touchSession(sessionId: string, ttlMs: number): Promise<void>;
  terminateSession(sessionId: string): Promise<void>;
  pruneExpired(): Promise<number>;
  countActive(): Promise<number>;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function constantTimeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const MAX_FAILED_JOIN_ATTEMPTS = 5;

export class InMemorySessionStore implements ISessionStore {
  private readonly sessions = new Map<string, SignalingSession>();
  private readonly codeIndex = new Map<string, string>(); // pairingCodeHash -> sessionId (temporary index for 6-digit lookup)
  private readonly maxSessions: number;

  constructor(maxSessions: number = 5000) {
    this.maxSessions = maxSessions;
  }

  async createSession(ttlMs: number): Promise<CreateSessionResult> {
    await this.pruneExpired();
    if (this.sessions.size >= this.maxSessions) {
      throw new Error('SESSION_CAPACITY_REACHED');
    }

    const now = Date.now();
    const sessionId = crypto.randomBytes(16).toString('base64url');
    let pairingCode = '';
    let globalCodeHash = '';

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const candidate = String(crypto.randomInt(100_000, 1_000_000));
      const hash = sha256Hex(`code:${candidate}`);
      if (!this.codeIndex.has(hash)) {
        pairingCode = candidate;
        globalCodeHash = hash;
        break;
      }
    }
    if (!pairingCode) {
      throw new Error('SESSION_CAPACITY_REACHED');
    }

    const hostPeerId = `peer_${crypto.randomBytes(8).toString('hex')}`;
    const hostAuthToken = crypto.randomBytes(32).toString('base64url');

    const session: SignalingSession = {
      sessionId,
      pairingCodeHash: sha256Hex(`${sessionId}:${pairingCode}`),
      createdAt: now,
      expiresAt: now + ttlMs,
      failedJoinAttempts: 0,
      locked: false,
      host: {
        peerId: hostPeerId,
        role: 'host',
        authTokenHash: sha256Hex(hostAuthToken),
        connected: false,
        joinedAt: now,
      },
      guest: null,
    };

    this.sessions.set(sessionId, session);
    this.codeIndex.set(globalCodeHash, sessionId);

    return {
      sessionId,
      pairingCode,
      hostPeerId,
      hostAuthToken,
      expiresAt: session.expiresAt,
    };
  }

  async joinByCodeOnly(pairingCode: string): Promise<JoinSessionResult> {
    await this.pruneExpired();
    const globalCodeHash = sha256Hex(`code:${pairingCode}`);
    const sessionId = this.codeIndex.get(globalCodeHash);
    if (!sessionId) {
      throw new Error('SESSION_EXPIRED_OR_NOT_FOUND');
    }
    return this.joinWithPairingCode(sessionId, pairingCode);
  }

  async joinWithPairingCode(sessionId: string, pairingCode: string): Promise<JoinSessionResult> {
    const session = this.sessions.get(sessionId);
    const now = Date.now();

    if (!session || session.expiresAt <= now) {
      if (session) this.deleteSession(sessionId);
      throw new Error('SESSION_EXPIRED_OR_NOT_FOUND');
    }

    if (session.locked) {
      throw new Error('SESSION_LOCKED');
    }

    if (session.guest !== null) {
      throw new Error('SESSION_ALREADY_PAIRED');
    }

    const candidateHash = sha256Hex(`${sessionId}:${pairingCode}`);
    if (!constantTimeEqualHex(candidateHash, session.pairingCodeHash)) {
      session.failedJoinAttempts += 1;
      if (session.failedJoinAttempts >= MAX_FAILED_JOIN_ATTEMPTS) {
        session.locked = true;
      }
      throw new Error('INVALID_PAIRING_CODE');
    }

    const guestPeerId = `peer_${crypto.randomBytes(8).toString('hex')}`;
    const guestAuthToken = crypto.randomBytes(32).toString('base64url');

    session.guest = {
      peerId: guestPeerId,
      role: 'guest',
      authTokenHash: sha256Hex(guestAuthToken),
      connected: false,
      joinedAt: now,
    };

    // Once paired, remove from 6-digit lookup index so the code cannot be reused
    const globalCodeHash = sha256Hex(`code:${pairingCode}`);
    this.codeIndex.delete(globalCodeHash);

    return {
      sessionId,
      guestPeerId,
      guestAuthToken,
      hostPeerId: session.host.peerId,
      expiresAt: session.expiresAt,
    };
  }

  async verifyPeerToken(
    sessionId: string,
    peerId: string,
    authToken: string
  ): Promise<SessionPeer | null> {
    const session = this.sessions.get(sessionId);
    if (!session || session.expiresAt <= Date.now()) {
      if (session) this.deleteSession(sessionId);
      return null;
    }

    const tokenHash = sha256Hex(authToken);
    if (
      session.host.peerId === peerId &&
      constantTimeEqualHex(tokenHash, session.host.authTokenHash)
    ) {
      return session.host;
    }
    if (
      session.guest &&
      session.guest.peerId === peerId &&
      constantTimeEqualHex(tokenHash, session.guest.authTokenHash)
    ) {
      return session.guest;
    }
    return null;
  }

  async getSession(sessionId: string): Promise<SignalingSession | null> {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    if (session.expiresAt <= Date.now()) {
      this.deleteSession(sessionId);
      return null;
    }
    return session;
  }

  async setPeerConnected(sessionId: string, peerId: string, connected: boolean): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    if (session.host.peerId === peerId) {
      session.host.connected = connected;
    } else if (session.guest && session.guest.peerId === peerId) {
      session.guest.connected = connected;
    }
  }

  async touchSession(sessionId: string, ttlMs: number): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    const minActiveTtl = Math.max(ttlMs, 15 * 60_000); // At least 15m rolling window while tab stays open
    const nextExpiry = Date.now() + minActiveTtl;
    if (nextExpiry > session.expiresAt) {
      session.expiresAt = nextExpiry;
    }
  }

  async terminateSession(sessionId: string): Promise<void> {
    this.deleteSession(sessionId);
  }

  private deleteSession(sessionId: string): void {
    this.sessions.delete(sessionId);
    for (const [hash, id] of this.codeIndex.entries()) {
      if (id === sessionId) {
        this.codeIndex.delete(hash);
      }
    }
  }

  async pruneExpired(): Promise<number> {
    const now = Date.now();
    let removed = 0;
    for (const [id, session] of this.sessions.entries()) {
      if (session.expiresAt <= now) {
        this.deleteSession(id);
        removed += 1;
      }
    }
    return removed;
  }

  async countActive(): Promise<number> {
    await this.pruneExpired();
    return this.sessions.size;
  }
}
