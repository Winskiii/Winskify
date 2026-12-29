import 'server-only';
import crypto from 'node:crypto';
import { getDbClient, toPgBytea } from '@/lib/db/client';
import type { ResolvedSession, SessionRow } from '@/lib/db/types';
import { sanitizeSingleLine } from '@/lib/security';

const SESSION_COLUMNS =
  'id, user_id, device_label, created_at, last_seen_at, idle_expires_at, absolute_expires_at, revoked_at';

const SESSION_CACHE_TTL_MS = 15_000;
const sessionCache = new Map<string, { value: ResolvedSession; expiresAtMs: number }>();

function isCacheEnabled(): boolean {
  return process.env.NODE_ENV !== 'test';
}

export function clearSessionCacheForUser(userId: string): void {
  for (const [key, entry] of sessionCache.entries()) {
    if (entry.value.user_id === userId) {
      sessionCache.delete(key);
    }
  }
}

export function clearSessionCacheById(sessionId: string): void {
  for (const [key, entry] of sessionCache.entries()) {
    if (entry.value.session_id === sessionId) {
      sessionCache.delete(key);
    }
  }
}

export function hashSessionToken(rawToken: string): Buffer {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest();
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export async function createSession(
  userId: string,
  deviceLabel: string | null,
  ipHash: Buffer | null
): Promise<{ rawToken: string; session: SessionRow }> {
  const db = getDbClient();
  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const safeLabel = deviceLabel ? sanitizeSingleLine(deviceLabel, 80) : null;

  const { data, error } = await db
    .from('sessions')
    .insert({
      user_id: userId,
      token_hash: toPgBytea(tokenHash),
      device_label: safeLabel,
      ip_hash: ipHash ? toPgBytea(ipHash) : null,
    })
    .select(SESSION_COLUMNS)
    .single();

  if (error || !data) {
    throw new Error(`Failed to create session: ${error?.message ?? 'unknown error'}`);
  }

  return { rawToken, session: data as SessionRow };
}

export async function resolveSession(tokenHash: Buffer): Promise<ResolvedSession | null> {
  const cacheKey = tokenHash.toString('hex');
  const now = Date.now();
  if (isCacheEnabled()) {
    const cached = sessionCache.get(cacheKey);
    if (cached && cached.expiresAtMs > now) {
      return cached.value;
    }
    if (cached) sessionCache.delete(cacheKey);
  }

  const db = getDbClient();
  const { data, error } = await db.rpc('resolve_session', {
    p_token_hash: toPgBytea(tokenHash),
  });

  if (error) {
    throw new Error(`Failed to resolve session: ${error.message}`);
  }

  const rows = Array.isArray(data) ? (data as ResolvedSession[]) : [];
  const resolved = rows[0] ?? null;

  if (resolved && isCacheEnabled()) {
    sessionCache.set(cacheKey, { value: resolved, expiresAtMs: now + SESSION_CACHE_TTL_MS });
  }

  return resolved;
}

export async function listSessions(userId: string): Promise<SessionRow[]> {
  const db = getDbClient();
  const nowIso = new Date().toISOString();
  const { data, error } = await db
    .from('sessions')
    .select(SESSION_COLUMNS)
    .eq('user_id', userId)
    .is('revoked_at', null)
    .gt('idle_expires_at', nowIso)
    .gt('absolute_expires_at', nowIso)
    .order('last_seen_at', { ascending: false });

  if (error) {
    throw new Error(`Failed to list sessions: ${error.message}`);
  }

  return (data as SessionRow[]) ?? [];
}

/**
 * Revokes a single session owned by `userId`.
 * Always scopes by BOTH `id` AND `user_id` to prevent IDOR (Security Bible SB-17).
 */
export async function revokeSession(userId: string, sessionId: string): Promise<boolean> {
  const db = getDbClient();
  const { data, error } = await db
    .from('sessions')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', sessionId)
    .eq('user_id', userId)
    .is('revoked_at', null)
    .select('id');

  if (error) {
    throw new Error(`Failed to revoke session: ${error.message}`);
  }

  clearSessionCacheById(sessionId);
  return Array.isArray(data) && data.length > 0;
}

export async function revokeAll(userId: string, exceptSessionId?: string): Promise<number> {
  const db = getDbClient();
  const { data, error } = await db.rpc('revoke_user_sessions', {
    p_user_id: userId,
    p_except: exceptSessionId ?? null,
  });

  if (error) {
    throw new Error(`Failed to revoke user sessions: ${error.message}`);
  }

  clearSessionCacheForUser(userId);
  return typeof data === 'number' ? data : 0;
}
