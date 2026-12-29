import 'server-only';
import { z } from 'zod';

const base64Key32BytesSchema = z
  .string()
  .min(1)
  .refine((val) => {
    try {
      return Buffer.from(val, 'base64').length === 32;
    } catch {
      return false;
    }
  }, 'Must be a base64-encoded 32-byte key');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  SPOTIFY_CLIENT_ID: z.string().min(1),
  SPOTIFY_CLIENT_SECRET: z.string().min(1),
  SPOTIFY_REDIRECT_URI: z.string().url(),
  ALLOWED_SPOTIFY_USER_IDS: z.string().min(1),
  TOKEN_ENC_KEY: base64Key32BytesSchema,
  TOKEN_ENC_KEY_PREVIOUS: base64Key32BytesSchema.optional(),
  IP_HASH_SALT: z.string().min(16),
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  UPSTASH_REDIS_REST_URL: z.string().url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
  CRON_SECRET: z.string().min(16),
  NEXT_PUBLIC_SITE_URL: z.string().url(),
  SPOTIFY_EXTRA_SCOPES: z.enum(['0', '1', 'true', 'false']).optional(),
  MOCK_SPOTIFY: z.enum(['0', '1']).optional(),
});

export type AppEnv = z.infer<typeof envSchema> & {
  allowedSpotifyUserIds: ReadonlySet<string>;
  /** True only when ALLOWED_SPOTIFY_USER_IDS is explicitly set to "*" (or "all"). */
  allowAllSpotifyUsers: boolean;
  isProduction: boolean;
  isMockSpotify: boolean;
  extraSpotifyScopes: boolean;
};

const VALID_SPOTIFY_USER_ID_REGEX = /^[A-Za-z0-9._-]{1,64}$/;

// Deterministic non-secret defaults strictly for NODE_ENV === 'test' or MOCK_SPOTIFY=1 in dev.
// NEVER used in production.
const TEST_DEFAULTS = {
  SPOTIFY_CLIENT_ID: 'test-spotify-client-id',
  SPOTIFY_CLIENT_SECRET: 'test-spotify-client-secret',
  SPOTIFY_REDIRECT_URI: 'http://127.0.0.1:8888/callback',
  ALLOWED_SPOTIFY_USER_IDS: 'winston-test-user',
  TOKEN_ENC_KEY: Buffer.alloc(32, 7).toString('base64'),
  IP_HASH_SALT: 'test-ip-hash-salt-0123456789abcdef',
  SUPABASE_URL: 'http://127.0.0.1:54321',
  SUPABASE_SERVICE_ROLE_KEY: 'test-supabase-service-role-key',
  CRON_SECRET: 'test-cron-secret-0123456789abcdef',
  NEXT_PUBLIC_SITE_URL: 'http://127.0.0.1:8888',
} as const;

let cachedEnv: AppEnv | null = null;

function isNonProdFallbackAllowed(): boolean {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  if (nodeEnv === 'test') return true;
  if (nodeEnv === 'development' && process.env.MOCK_SPOTIFY === '1') return true;
  // Allow static build phase to inspect env structure without failing if live secrets aren't mounted locally
  if (process.env.NEXT_PHASE === 'phase-production-build') return true;
  return false;
}

export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;

  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const isProduction = nodeEnv === 'production';

  // Fail closed if MOCK_SPOTIFY=1 is accidentally set in real production runtime
  if (
    isProduction &&
    process.env.NEXT_PHASE !== 'phase-production-build' &&
    process.env.MOCK_SPOTIFY === '1'
  ) {
    throw new Error('MOCK_SPOTIFY=1 is forbidden in production');
  }

  const allowFallback = isNonProdFallbackAllowed();

  const trimEnv = (val: string | undefined): string | undefined => {
    const trimmed = val?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  };

  const raw: Record<string, string | undefined> = {
    NODE_ENV: nodeEnv,
    SPOTIFY_CLIENT_ID:
      trimEnv(process.env.SPOTIFY_CLIENT_ID) ??
      (allowFallback ? TEST_DEFAULTS.SPOTIFY_CLIENT_ID : undefined),
    SPOTIFY_CLIENT_SECRET:
      trimEnv(process.env.SPOTIFY_CLIENT_SECRET) ??
      (allowFallback ? TEST_DEFAULTS.SPOTIFY_CLIENT_SECRET : undefined),
    SPOTIFY_REDIRECT_URI:
      trimEnv(process.env.SPOTIFY_REDIRECT_URI) ??
      (allowFallback ? TEST_DEFAULTS.SPOTIFY_REDIRECT_URI : undefined),
    ALLOWED_SPOTIFY_USER_IDS:
      trimEnv(process.env.ALLOWED_SPOTIFY_USER_IDS) ??
      (allowFallback ? TEST_DEFAULTS.ALLOWED_SPOTIFY_USER_IDS : undefined),
    TOKEN_ENC_KEY:
      trimEnv(process.env.TOKEN_ENC_KEY) ??
      (allowFallback ? TEST_DEFAULTS.TOKEN_ENC_KEY : undefined),
    TOKEN_ENC_KEY_PREVIOUS: trimEnv(process.env.TOKEN_ENC_KEY_PREVIOUS),
    IP_HASH_SALT:
      trimEnv(process.env.IP_HASH_SALT) ??
      (allowFallback ? TEST_DEFAULTS.IP_HASH_SALT : undefined),
    SUPABASE_URL:
      trimEnv(process.env.SUPABASE_URL) ??
      (allowFallback ? TEST_DEFAULTS.SUPABASE_URL : undefined),
    SUPABASE_SERVICE_ROLE_KEY:
      trimEnv(process.env.SUPABASE_SERVICE_ROLE_KEY) ??
      (allowFallback ? TEST_DEFAULTS.SUPABASE_SERVICE_ROLE_KEY : undefined),
    UPSTASH_REDIS_REST_URL:
      trimEnv(process.env.UPSTASH_REDIS_REST_URL) ?? trimEnv(process.env.KV_REST_API_URL),
    UPSTASH_REDIS_REST_TOKEN:
      trimEnv(process.env.UPSTASH_REDIS_REST_TOKEN) ?? trimEnv(process.env.KV_REST_API_TOKEN),
    CRON_SECRET:
      trimEnv(process.env.CRON_SECRET) ??
      (allowFallback ? TEST_DEFAULTS.CRON_SECRET : undefined),
    NEXT_PUBLIC_SITE_URL:
      trimEnv(process.env.NEXT_PUBLIC_SITE_URL) ??
      (allowFallback ? TEST_DEFAULTS.NEXT_PUBLIC_SITE_URL : undefined),
    SPOTIFY_EXTRA_SCOPES: trimEnv(process.env.SPOTIFY_EXTRA_SCOPES),
    MOCK_SPOTIFY: trimEnv(process.env.MOCK_SPOTIFY),
  };

  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const missingFields = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid server environment configuration: ${missingFields}`);
  }

  // In production runtime (not build phase), Upstash Redis is mandatory (fail closed, SB-22)
  if (
    isProduction &&
    process.env.NEXT_PHASE !== 'phase-production-build' &&
    (!parsed.data.UPSTASH_REDIS_REST_URL || !parsed.data.UPSTASH_REDIS_REST_TOKEN)
  ) {
    throw new Error(
      'Invalid server environment configuration: UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required in production'
    );
  }

  const allowedIds = parsed.data.ALLOWED_SPOTIFY_USER_IDS.split(',')
    .map((id) => id.trim())
    .filter((id) => id.length > 0);

  if (allowedIds.length === 0) {
    throw new Error(
      'ALLOWED_SPOTIFY_USER_IDS must include at least one Spotify user ID or "*" for open multi-user mode'
    );
  }

  const allowAllSpotifyUsers = allowedIds.some(
    (entry) => entry === '*' || entry.toLowerCase() === 'all'
  );
  const explicitAllowedIds = allowAllSpotifyUsers
    ? []
    : allowedIds.filter((entry) => entry !== '*' && entry.toLowerCase() !== 'all');

  const isMockSpotify = !isProduction && parsed.data.MOCK_SPOTIFY === '1';
  const extraSpotifyScopes =
    parsed.data.SPOTIFY_EXTRA_SCOPES === '1' || parsed.data.SPOTIFY_EXTRA_SCOPES === 'true';

  cachedEnv = {
    ...parsed.data,
    allowedSpotifyUserIds: new Set(explicitAllowedIds),
    allowAllSpotifyUsers,
    isProduction,
    isMockSpotify,
    extraSpotifyScopes,
  };

  return cachedEnv;
}

export function isSpotifyUserAllowed(spotifyUserId: string): boolean {
  if (!spotifyUserId || !VALID_SPOTIFY_USER_ID_REGEX.test(spotifyUserId)) {
    return false;
  }
  const env = getEnv();
  if (env.allowAllSpotifyUsers) {
    return true;
  }
  return env.allowedSpotifyUserIds.has(spotifyUserId);
}

export function resetEnvCacheForTest(): void {
  cachedEnv = null;
}
