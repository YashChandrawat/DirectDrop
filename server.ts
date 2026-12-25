import "dotenv/config";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { WebSocket, WebSocketServer } from "ws";
import { loadServerConfig } from "./server/config.ts";
import {
  joinSessionBodySchema,
  turnCredentialsBodySchema,
  wsIncomingMessageSchema,
} from "./server/schemas.ts";
import { InMemorySessionStore, type PeerRole } from "./server/sessionStore.ts";
import { generateTurnIceServers } from "./server/turnCredentials.ts";

interface SocketContext {
  socket: WebSocket;
  sessionId: string | null;
  peerId: string | null;
  role: PeerRole | null;
  authenticated: boolean;
  msgTimestamps: number[];
  authTimer: NodeJS.Timeout | null;
  missedPongs: number;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const config = loadServerConfig();
const sessionStore = new InMemorySessionStore(config.MAX_SESSIONS_TOTAL);
const app = express();
const server = http.createServer(app);

// Map key: `${sessionId}:${peerId}` -> active WebSocket
const connectedSockets = new Map<string, WebSocket>();
const ipBuckets = new Map<string, RateBucket>();

const counters = {
  sessionsCreated: 0,
  sessionsJoined: 0,
  turnIssued: 0,
  wsRejected: 0,
};

function getClientIp(req: http.IncomingMessage): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.socket.remoteAddress ?? "unknown";
}

function isOriginAllowed(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // Same-origin non-CORS or server health checks

  if (config.allowedOrigins.includes(origin)) {
    return true;
  }

  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }

  const forwardedHost = req.headers["x-forwarded-host"];
  const hostHeader =
    (typeof forwardedHost === "string" && forwardedHost.split(",")[0].trim()) ||
    req.headers.host ||
    "";

  if (hostHeader && originUrl.host === hostHeader) {
    return true;
  }

  if (config.NODE_ENV !== "production") {
    const h = originUrl.hostname;
    if (h === "localhost" || h === "127.0.0.1" || h === "[::1]") {
      return true;
    }
  }

  return false;
}

function checkIpRateLimit(
  ip: string,
  limit: number,
  windowMs: number,
): boolean {
  const now = Date.now();
  const bucket = ipBuckets.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    ipBuckets.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= limit) {
    return false;
  }
  bucket.count += 1;
  return true;
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function socketKey(sessionId: string, peerId: string): string {
  return `${sessionId}:${peerId}`;
}

app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));

// Security headers for app responses
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Permissions-Policy",
    "camera=(self), microphone=(), geolocation=()",
  );
  next();
});

// Origin & CORS guard for API routes
app.use("/api", (req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    if (!isOriginAllowed(req)) {
      res
        .status(403)
        .json({
          error: "ORIGIN_NOT_ALLOWED",
          message: "Request origin is not permitted.",
        });
      return;
    }
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  const ip = getClientIp(req);
  if (!checkIpRateLimit(ip, config.RATE_LIMIT_MAX_PER_MIN, 60_000)) {
    res
      .status(429)
      .json({
        error: "RATE_LIMITED",
        message: "Too many requests. Please wait a moment.",
      });
    return;
  }
  next();
});

app.get("/health", async (_req: Request, res: Response) => {
  try {
    const activeSessions = await sessionStore.countActive();
    res.json({
      status: "ok",
      version: config.APP_VERSION,
      activeSessions,
      connectedSockets: connectedSockets.size,
      turnConfigured:
        config.turnUrls.length > 0 && config.TURN_SHARED_SECRET.length > 0,
      counters,
    });
  } catch {
    res.status(500).json({ status: "error" });
  }
});

app.post("/api/sessions", async (_req: Request, res: Response) => {
  try {
    const created = await sessionStore.createSession(config.SESSION_TTL_MS);
    counters.sessionsCreated += 1;
    res.status(201).json(created);
  } catch (err) {
    if (err instanceof Error && err.message === "SESSION_CAPACITY_REACHED") {
      res
        .status(503)
        .json({
          error: "SESSION_CAPACITY_REACHED",
          message: "Server is at capacity. Try again shortly.",
        });
      return;
    }
    res
      .status(500)
      .json({ error: "INTERNAL_ERROR", message: "Unable to create session." });
  }
});

app.post("/api/sessions/join", async (req: Request, res: Response) => {
  const parsed = joinSessionBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "INVALID_REQUEST",
      message: "Please enter a valid 6-digit pairing code.",
    });
    return;
  }

  try {
    const joined = parsed.data.sessionId
      ? await sessionStore.joinWithPairingCode(
          parsed.data.sessionId,
          parsed.data.pairingCode,
        )
      : await sessionStore.joinByCodeOnly(parsed.data.pairingCode);

    counters.sessionsJoined += 1;

    res.status(200).json(joined);
  } catch (err) {
    const code = err instanceof Error ? err.message : "JOIN_FAILED";
    if (code === "SESSION_EXPIRED_OR_NOT_FOUND") {
      res
        .status(404)
        .json({
          error: code,
          message: "No active session found for that pairing code.",
        });
      return;
    }
    if (code === "SESSION_LOCKED") {
      res
        .status(423)
        .json({
          error: code,
          message: "Session locked after too many failed attempts.",
        });
      return;
    }
    if (code === "SESSION_ALREADY_PAIRED") {
      res
        .status(409)
        .json({
          error: code,
          message: "This pairing session already has two connected devices.",
        });
      return;
    }
    if (code === "INVALID_PAIRING_CODE") {
      res.status(403).json({ error: code, message: "Incorrect pairing code." });
      return;
    }
    res
      .status(500)
      .json({ error: "INTERNAL_ERROR", message: "Unable to join session." });
  }
});

app.post("/api/turn-credentials", async (req: Request, res: Response) => {
  const parsed = turnCredentialsBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res
      .status(400)
      .json({
        error: "INVALID_REQUEST",
        message: "Missing or invalid session credentials.",
      });
    return;
  }

  try {
    const peer = await sessionStore.verifyPeerToken(
      parsed.data.sessionId,
      parsed.data.peerId,
      parsed.data.authToken,
    );
    if (!peer) {
      res
        .status(401)
        .json({
          error: "UNAUTHORIZED",
          message: "Invalid or expired session token.",
        });
      return;
    }

    const response = generateTurnIceServers({
      stunUrls: config.stunUrls,
      turnUrls: config.turnUrls,
      sharedSecret: config.TURN_SHARED_SECRET,
      ttlSeconds: config.TURN_TTL_SECONDS,
      peerId: peer.peerId,
    });
    counters.turnIssued += 1;
    res.json(response);
  } catch {
    res
      .status(500)
      .json({
        error: "INTERNAL_ERROR",
        message: "Unable to issue ICE configuration.",
      });
  }
});

const wss = new WebSocketServer({
  noServer: true,
  maxPayload: config.MAX_WS_PAYLOAD_BYTES,
});

server.on("upgrade", (req, socket, head) => {
  const url = new URL(
    req.url ?? "/",
    `http://${req.headers.host ?? "localhost"}`,
  );
  if (url.pathname !== "/ws") {
    // Allow Vite / other dev handlers if any, otherwise ignore non-/ws upgrades
    return;
  }

  if (!isOriginAllowed(req)) {
    counters.wsRejected += 1;
    socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
    socket.destroy();
    return;
  }

  const ip = getClientIp(req);
  if (
    !checkIpRateLimit(
      `ws:${ip}`,
      Math.max(30, config.RATE_LIMIT_MAX_PER_MIN),
      60_000,
    )
  ) {
    counters.wsRejected += 1;
    socket.write("HTTP/1.1 429 Too Many Requests\r\n\r\n");
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit("connection", ws, req);
  });
});

wss.on("connection", (socket: WebSocket) => {
  const ctx: SocketContext = {
    socket,
    sessionId: null,
    peerId: null,
    role: null,
    authenticated: false,
    msgTimestamps: [],
    authTimer: null,
    missedPongs: 0,
  };

  socket.on("pong", () => {
    ctx.missedPongs = 0;
    if (ctx.authenticated && ctx.sessionId) {
      void sessionStore.touchSession(ctx.sessionId, config.SESSION_TTL_MS);
    }
  });

  const pingTimer = setInterval(() => {
    if (socket.readyState !== WebSocket.OPEN) {
      clearInterval(pingTimer);
      return;
    }
    if (ctx.missedPongs >= 3) {
      clearInterval(pingTimer);
      socket.terminate();
      return;
    }
    ctx.missedPongs += 1;
    try {
      socket.ping();
    } catch {
      clearInterval(pingTimer);
    }
  }, 20_000);
  pingTimer.unref();

  ctx.authTimer = setTimeout(() => {
    if (!ctx.authenticated) {
      sendJson(socket, {
        type: "error",
        code: "AUTH_TIMEOUT",
        message: "Authentication timed out.",
      });
      socket.close(4001, "Auth timeout");
    }
  }, 8_000);

  const allowWsMessage = (): boolean => {
    const now = Date.now();
    ctx.msgTimestamps = ctx.msgTimestamps.filter((ts) => now - ts < 10_000);
    if (ctx.msgTimestamps.length >= 60) {
      return false;
    }
    ctx.msgTimestamps.push(now);
    return true;
  };

  const cleanup = async () => {
    clearInterval(pingTimer);
    if (ctx.authTimer) {
      clearTimeout(ctx.authTimer);
      ctx.authTimer = null;
    }
    if (!ctx.authenticated || !ctx.sessionId || !ctx.peerId) {
      return;
    }
    const key = socketKey(ctx.sessionId, ctx.peerId);
    if (connectedSockets.get(key) !== socket) {
      // Replaced by a newer socket from the same verified peer — do not mark offline.
      return;
    }
    connectedSockets.delete(key);
    await sessionStore.setPeerConnected(ctx.sessionId, ctx.peerId, false);
    const session = await sessionStore.getSession(ctx.sessionId);
    if (!session) return;
    const remotePeer = ctx.role === "host" ? session.guest : session.host;
    if (remotePeer) {
      const remoteWs = connectedSockets.get(
        socketKey(session.sessionId, remotePeer.peerId),
      );
      if (remoteWs) {
        sendJson(remoteWs, { type: "peer-disconnected", peerId: ctx.peerId });
      }
    }
  };

  socket.on("message", async (rawData, isBinary) => {
    if (isBinary) {
      sendJson(socket, {
        type: "error",
        code: "BINARY_NOT_ALLOWED",
        message: "Signaling channel accepts JSON only.",
      });
      return;
    }
    if (!allowWsMessage()) {
      sendJson(socket, {
        type: "error",
        code: "RATE_LIMITED",
        message: "Signaling message rate limit exceeded.",
      });
      socket.close(4008, "Rate limited");
      return;
    }

    let decoded: unknown;
    try {
      decoded = JSON.parse(rawData.toString("utf8"));
    } catch {
      sendJson(socket, {
        type: "error",
        code: "INVALID_JSON",
        message: "Malformed signaling message.",
      });
      return;
    }

    const parsed = wsIncomingMessageSchema.safeParse(decoded);
    if (!parsed.success) {
      sendJson(socket, {
        type: "error",
        code: "INVALID_MESSAGE",
        message: "Unsupported signaling message format.",
      });
      return;
    }

    const msg = parsed.data;

    if (msg.type === "auth") {
      if (ctx.authenticated) {
        sendJson(socket, {
          type: "error",
          code: "ALREADY_AUTHENTICATED",
          message: "Socket is already authenticated.",
        });
        return;
      }

      const peer = await sessionStore.verifyPeerToken(
        msg.sessionId,
        msg.peerId,
        msg.authToken,
      );
      if (!peer) {
        counters.wsRejected += 1;
        sendJson(socket, {
          type: "error",
          code: "AUTH_FAILED",
          message: "Invalid or expired session token.",
        });
        socket.close(4003, "Auth failed");
        return;
      }

      const key = socketKey(msg.sessionId, msg.peerId);
      const existing = connectedSockets.get(key);
      if (existing && existing !== socket) {
        // Verified peer is reconnecting (e.g. after mobile app/tab switch left a half-open socket).
        // Replace the stale socket cleanly instead of rejecting with DUPLICATE_SOCKET.
        connectedSockets.delete(key);
        try {
          existing.terminate();
        } catch {
          // Ignore close errors on stale socket
        }
      }

      if (ctx.authTimer) {
        clearTimeout(ctx.authTimer);
        ctx.authTimer = null;
      }

      ctx.authenticated = true;
      ctx.sessionId = msg.sessionId;
      ctx.peerId = peer.peerId;
      ctx.role = peer.role;
      ctx.missedPongs = 0;
      connectedSockets.set(key, socket);
      await sessionStore.setPeerConnected(msg.sessionId, peer.peerId, true);
      await sessionStore.touchSession(msg.sessionId, config.SESSION_TTL_MS);

      const session = await sessionStore.getSession(msg.sessionId);
      const remotePeer = session
        ? peer.role === "host"
          ? session.guest
          : session.host
        : null;
      const remoteConnected = Boolean(
        remotePeer &&
        connectedSockets.get(socketKey(msg.sessionId, remotePeer.peerId))
          ?.readyState === WebSocket.OPEN,
      );

      sendJson(socket, {
        type: "auth-ok",
        sessionId: msg.sessionId,
        peerId: peer.peerId,
        role: peer.role,
        remotePeerId: remotePeer?.peerId ?? null,
        remoteConnected,
      });

      if (remotePeer) {
        const remoteWs = connectedSockets.get(
          socketKey(msg.sessionId, remotePeer.peerId),
        );
        if (remoteWs) {
          sendJson(remoteWs, {
            type: "peer-joined",
            peerId: peer.peerId,
            role: peer.role,
          });
        }
      }
      return;
    }

    if (!ctx.authenticated || !ctx.sessionId || !ctx.peerId || !ctx.role) {
      sendJson(socket, {
        type: "error",
        code: "UNAUTHORIZED",
        message: "Authenticate before signaling.",
      });
      socket.close(4001, "Unauthorized");
      return;
    }

    if (msg.type === "ping") {
      await sessionStore.touchSession(ctx.sessionId, config.SESSION_TTL_MS);
      sendJson(socket, { type: "pong", ts: Date.now() });
      return;
    }

    const session = await sessionStore.getSession(ctx.sessionId);
    if (!session) {
      sendJson(socket, {
        type: "error",
        code: "SESSION_EXPIRED",
        message: "Pairing session expired.",
      });
      socket.close(4004, "Session expired");
      return;
    }
    await sessionStore.touchSession(ctx.sessionId, config.SESSION_TTL_MS);

    if (msg.type === "terminate") {
      const otherPeer = ctx.role === "host" ? session.guest : session.host;
      if (otherPeer) {
        const otherWs = connectedSockets.get(
          socketKey(session.sessionId, otherPeer.peerId),
        );
        if (otherWs) {
          sendJson(otherWs, { type: "terminate", fromPeerId: ctx.peerId });
          otherWs.close(1000, "Session terminated");
        }
        connectedSockets.delete(socketKey(session.sessionId, otherPeer.peerId));
      }
      connectedSockets.delete(socketKey(session.sessionId, ctx.peerId));
      await sessionStore.terminateSession(session.sessionId);
      socket.close(1000, "Session terminated");
      return;
    }

    const targetPeer = ctx.role === "host" ? session.guest : session.host;
    if (!targetPeer) {
      sendJson(socket, {
        type: "error",
        code: "PEER_NOT_JOINED",
        message: "Waiting for the other device to join.",
      });
      return;
    }

    const targetWs = connectedSockets.get(
      socketKey(session.sessionId, targetPeer.peerId),
    );
    if (!targetWs || targetWs.readyState !== WebSocket.OPEN) {
      sendJson(socket, {
        type: "error",
        code: "PEER_OFFLINE",
        message: "The other device is not currently connected.",
      });
      return;
    }

    if (msg.type === "offer") {
      sendJson(targetWs, {
        type: "offer",
        fromPeerId: ctx.peerId,
        sdp: msg.sdp,
      });
    } else if (msg.type === "answer") {
      sendJson(targetWs, {
        type: "answer",
        fromPeerId: ctx.peerId,
        sdp: msg.sdp,
      });
    } else if (msg.type === "ice-candidate") {
      sendJson(targetWs, {
        type: "ice-candidate",
        fromPeerId: ctx.peerId,
        candidate: msg.candidate,
      });
    } else if (msg.type === "connection-request") {
      sendJson(targetWs, {
        type: "connection-request",
        fromPeerId: ctx.peerId,
      });
    } else if (msg.type === "connection-reject") {
      sendJson(targetWs, { type: "connection-reject", fromPeerId: ctx.peerId });
    } else if (msg.type === "reconnect-request") {
      sendJson(targetWs, { type: "reconnect-request", fromPeerId: ctx.peerId });
    }
  });

  socket.on("close", () => {
    void cleanup();
  });

  socket.on("error", () => {
    void cleanup();
  });
});

// Periodic cleanup for expired sessions and stale rate limit buckets
const pruneTimer = setInterval(() => {
  void sessionStore.pruneExpired();
  const now = Date.now();
  for (const [key, bucket] of ipBuckets.entries()) {
    if (bucket.resetAt <= now) {
      ipBuckets.delete(key);
    }
  }
}, 60_000);
pruneTimer.unref();

async function mountFrontend() {
  if (config.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (req, res, next) => {
        if (
          req.path.startsWith("/api") ||
          req.path === "/ws" ||
          req.path === "/health"
        ) {
          next();
          return;
        }
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }
}

// Safe fallback error handler — never leak stack traces or internal details
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (
    err &&
    "type" in err &&
    (err as { type?: string }).type === "entity.too.large"
  ) {
    res
      .status(413)
      .json({
        error: "PAYLOAD_TOO_LARGE",
        message: "Request payload is too large.",
      });
    return;
  }
  res
    .status(500)
    .json({
      error: "INTERNAL_ERROR",
      message: "An unexpected server error occurred.",
    });
});

async function start() {
  await mountFrontend();
  server.listen(config.PORT, "0.0.0.0", () => {
    console.log(
      `[DirectDrop] Signaling + app server listening on http://0.0.0.0:${config.PORT} (${config.NODE_ENV})`,
    );
  });
}

start().catch((err) => {
  console.error(
    "[DirectDrop] Failed to start server:",
    err instanceof Error ? err.message : "Unknown error",
  );
  process.exit(1);
});
