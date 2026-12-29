import 'server-only';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { getEnv } from '@/lib/env';

export type RateLimitBucket =
  | 'auth:login'
  | 'auth:callback'
  | 'player:state'
  | 'player:action'
  | 'player:sdk-token'
  | 'read'
  | 'search'
  | 'write'
  | 'cover'
  | 'account:export'
  | 'account:delete'
  | 'share:view';

interface BucketConfig {
  requests: number;
  window: `${number} ${'s' | 'm' | 'h'}`;
  windowMs: number;
}

const BUCKET_CONFIGS: Record<RateLimitBucket, BucketConfig> = {
  'auth:login': { requests: 10, window: '1 m', windowMs: 60_000 },
  'auth:callback': { requests: 10, window: '1 m', windowMs: 60_000 },
  'player:state': { requests: 30, window: '1 m', windowMs: 60_000 },
  'player:action': { requests: 60, window: '1 m', windowMs: 60_000 },
  'player:sdk-token': { requests: 30, window: '1 m', windowMs: 60_000 },
  read: { requests: 120, window: '1 m', windowMs: 60_000 },
  search: { requests: 60, window: '1 m', windowMs: 60_000 },
  write: { requests: 60, window: '1 m', windowMs: 60_000 },
  cover: { requests: 5, window: '10 m', windowMs: 600_000 },
  'account:export': { requests: 3, window: '1 h', windowMs: 3_600_000 },
  'account:delete': { requests: 3, window: '1 h', windowMs: 3_600_000 },
  'share:view': { requests: 30, window: '1 m', windowMs: 60_000 },
};

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
}

let cachedRedis: Redis | null = null;
const upstashLimiters = new Map<RateLimitBucket, Ratelimit>();

// In-memory sliding window fallback strictly for NODE_ENV === 'test' or unconfigured dev.
const memoryWindows = new Map<string, number[]>();
const memoryRetryAfter = new Map<string, number>();
// Short local negative-cache (5s) for `ra:{uid}` so normal Spotify calls avoid an extra Redis round-trip.
const retryAfterCheckedAt = new Map<string, number>();
const RETRY_AFTER_NEGATIVE_TTL_MS = 5_000;

function isPlaceholderUrl(url: string): boolean {
  return /your-upstash|your-project-ref|replace-with|change-me|example\.com/i.test(url);
}

function getRedisClient(): Redis | null {
  const env = getEnv();
  if (
    !env.UPSTASH_REDIS_REST_URL ||
    !env.UPSTASH_REDIS_REST_TOKEN ||
    (!env.isProduction && isPlaceholderUrl(env.UPSTASH_REDIS_REST_URL))
  ) {
    if (env.isProduction && process.env.NEXT_PHASE !== 'phase-production-build') {
      throw new Error('Upstash Redis is required in production (fail closed)');
    }
    return null;
  }

  if (!cachedRedis) {
    cachedRedis = new Redis({
      url: env.UPSTASH_REDIS_REST_URL,
      token: env.UPSTASH_REDIS_REST_TOKEN,
    });
  }
  return cachedRedis;
}

function getUpstashLimiter(bucket: RateLimitBucket, redis: Redis): Ratelimit {
  const existing = upstashLimiters.get(bucket);
  if (existing) return existing;

  const cfg = BUCKET_CONFIGS[bucket];
  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(cfg.requests, cfg.window),
    prefix: `rl:${bucket}`,
  });
  upstashLimiters.set(bucket, limiter);
  return limiter;
}

function checkMemoryRateLimit(bucket: RateLimitBucket, subject: string): RateLimitResult {
  const cfg = BUCKET_CONFIGS[bucket];
  const key = `rl:${bucket}:${subject}`;
  const now = Date.now();
  const cutoff = now - cfg.windowMs;

  const hits = (memoryWindows.get(key) ?? []).filter((ts) => ts > cutoff);
  if (hits.length >= cfg.requests) {
    const oldest = hits[0] ?? now;
    const resetAtMs = oldest + cfg.windowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - now) / 1000));
    memoryWindows.set(key, hits);
    return {
      allowed: false,
      limit: cfg.requests,
      remaining: 0,
      resetAtMs,
      retryAfterSeconds,
    };
  }

  hits.push(now);
  memoryWindows.set(key, hits);
  return {
    allowed: true,
    limit: cfg.requests,
    remaining: Math.max(0, cfg.requests - hits.length),
    resetAtMs: now + cfg.windowMs,
    retryAfterSeconds: 0,
  };
}

/**
 * Checks a sliding-window rate limit for the given bucket and subject (e.g. `uid:<uuid>` or `ip:<sha256>`).
 * Fails closed in production if Upstash is unavailable.
 */
export async function checkRateLimit(
  bucket: RateLimitBucket,
  subject: string
): Promise<RateLimitResult> {
  const env = getEnv();
  if (env.NODE_ENV === 'test') {
    return checkMemoryRateLimit(bucket, subject);
  }

  const redis = getRedisClient();
  if (!redis) {
    return checkMemoryRateLimit(bucket, subject);
  }

  try {
    const limiter = getUpstashLimiter(bucket, redis);
    const res = await limiter.limit(subject);
    const now = Date.now();
    return {
      allowed: res.success,
      limit: res.limit,
      remaining: res.remaining,
      resetAtMs: res.reset,
      retryAfterSeconds: res.success ? 0 : Math.max(1, Math.ceil((res.reset - now) / 1000)),
    };
  } catch (err) {
    if (env.isProduction) {
      throw err;
    }
    return checkMemoryRateLimit(bucket, subject);
  }
}

/**
 * Records a Spotify `Retry-After` gate (`ra:{uid}`) in Redis (or memory in dev/test)
 * so we stop calling Spotify for that user until the backoff window expires.
 */
export async function setSpotifyRetryAfter(userId: string, retryAfterSeconds: number): Promise<void> {
  const clampedSec = Math.min(Math.max(1, Math.ceil(retryAfterSeconds)), 60);
  const untilMs = Date.now() + clampedSec * 1000;
  const env = getEnv();

  memoryRetryAfter.set(userId, untilMs);
  retryAfterCheckedAt.delete(userId);

  if (env.NODE_ENV === 'test') {
    return;
  }

  const redis = getRedisClient();
  if (!redis) {
    return;
  }

  try {
    await redis.set(`ra:${userId}`, String(untilMs), { ex: clampedSec });
  } catch (err) {
    if (env.isProduction) {
      throw err;
    }
  }
}

/**
 * Returns remaining seconds if the user is currently gated by a Spotify 429 Retry-After window, else 0.
 */
export async function getSpotifyRetryAfterRemaining(userId: string): Promise<number> {
  const now = Date.now();
  const localUntil = memoryRetryAfter.get(userId);
  if (localUntil && localUntil > now) {
    return Math.ceil((localUntil - now) / 1000);
  }

  const env = getEnv();
  if (env.NODE_ENV === 'test') {
    return 0;
  }

  const lastChecked = retryAfterCheckedAt.get(userId);
  if (lastChecked && now - lastChecked < RETRY_AFTER_NEGATIVE_TTL_MS) {
    return 0;
  }

  const redis = getRedisClient();
  if (!redis) {
    return 0;
  }

  try {
    const raw = await redis.get<string | number>(`ra:${userId}`);
    if (!raw) {
      retryAfterCheckedAt.set(userId, now);
      return 0;
    }
    const until = Number(raw);
    if (!Number.isFinite(until) || until <= now) {
      retryAfterCheckedAt.set(userId, now);
      return 0;
    }
    memoryRetryAfter.set(userId, until);
    return Math.ceil((until - now) / 1000);
  } catch (err) {
    if (env.isProduction) {
      throw err;
    }
    return 0;
  }
}

export function clearMemoryRateLimitsForTest(): void {
  memoryWindows.clear();
  memoryRetryAfter.clear();
  retryAfterCheckedAt.clear();
}
