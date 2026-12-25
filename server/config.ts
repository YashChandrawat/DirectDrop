import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  ALLOWED_ORIGINS: z.string().default(''),
  SESSION_TTL_MS: z.coerce.number().int().min(30_000).max(3_600_000).default(300_000),
  MAX_WS_PAYLOAD_BYTES: z.coerce.number().int().min(4096).max(262_144).default(65_536),
  MAX_SESSIONS_TOTAL: z.coerce.number().int().min(10).default(5000),
  RATE_LIMIT_MAX_PER_MIN: z.coerce.number().int().min(10).default(120),
  TURN_URLS: z.string().default(''),
  TURN_SHARED_SECRET: z.string().default(''),
  TURN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(300),
  STUN_URLS: z.string().default('stun:stun.l.google.com:19302'),
  APP_VERSION: z.string().default('1.0.0'),
});

export type ServerConfig = ReturnType<typeof loadServerConfig>;

export function loadServerConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = envSchema.parse(env);
  const allowedOrigins = parsed.ALLOWED_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const turnUrls = parsed.TURN_URLS.split(',')
    .map((u) => u.trim())
    .filter(Boolean);
  const stunUrls = parsed.STUN_URLS.split(',')
    .map((u) => u.trim())
    .filter(Boolean);

  return {
    ...parsed,
    allowedOrigins,
    turnUrls,
    stunUrls,
  };
}
