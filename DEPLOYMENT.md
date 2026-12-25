# DirectDrop Deployment Guide

DirectDrop runs as a single Node.js 22+ Express + WebSocket (`ws`) server on port `3000` serving both the static React bundle (`dist/`), ephemeral REST endpoints (`/api/*`, `/health`), and the signaling socket (`/ws`).

## Requirements

- **Node.js 22+** (supports native TypeScript execution for `server.ts`)
- **HTTPS / TLS termination** in production (required by browsers for Web Crypto API and WebRTC on non-localhost origins)
- **Optional `coturn` TURN relay** if peers must connect across symmetric NATs or strict corporate firewalls

## Environment Variables

Copy `.env.example` and configure:

- `ALLOWED_ORIGINS`: Comma-separated allowed browser origins (e.g. `https://drop.example.com`).
- `SESSION_TTL_MS`: Ephemeral pairing session lifetime in milliseconds (default `300000`).
- `STUN_URLS`: Comma-separated STUN URLs (default `stun:stun.l.google.com:19302`).
- `TURN_URLS`: Comma-separated TURN/TURNS URLs (e.g. `turn:turn.example.com:3478,turns:turn.example.com:5349`).
- `TURN_SHARED_SECRET`: Strong random secret matching `static-auth-secret` in `coturn/turnserver.conf`. Never expose this to the client.
- `TURN_TTL_SECONDS`: Ephemeral TURN credential lifetime in seconds (default `300`).

## Build & Run

```bash
npm ci
npm run build
NODE_ENV=production node server.ts
```

Or using Docker Compose:

```bash
docker compose up --build -d
```

## Reverse Proxy Note

Ensure your TLS reverse proxy (Caddy, Nginx, Cloudflare, etc.) forwards `Upgrade` and `Connection` headers on `/ws` and sets `X-Forwarded-Host` and `X-Forwarded-For`.

## Privacy Guarantee

- No file upload endpoints exist on the server.
- Transferred file bytes stay encrypted end-to-end (ECDH P-256 -> HKDF-SHA256 -> AES-256-GCM) inside the WebRTC DataChannel.
- Pairing codes are hashed with SHA-256 and locked out after 5 failed attempts.
- Transfer history is stored exclusively in the browser's `localStorage`.
