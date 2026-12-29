import 'server-only';
import crypto from 'node:crypto';
import { z } from 'zod';
import { getDbClient } from '@/lib/db/client';
import type { PublicShareRow } from '@/lib/db/types';
import { getEnv } from '@/lib/env';
import { sanitizeSingleLine } from '@/lib/security';

const SHARE_COLUMNS =
  'user_id, enabled, share_token, headline, show_now_playing, show_recent, show_top_tracks, show_top_artists, show_playlists, default_time_range, updated_at';

export const SHARE_TOKEN_REGEX = /^[A-Za-z0-9_-]{32,64}$/;

export const publicSharePatchSchema = z
  .object({
    enabled: z.boolean().optional(),
    headline: z.string().max(120).nullable().optional(),
    show_now_playing: z.boolean().optional(),
    show_recent: z.boolean().optional(),
    show_top_tracks: z.boolean().optional(),
    show_top_artists: z.boolean().optional(),
    show_playlists: z.boolean().optional(),
    default_time_range: z.enum(['short_term', 'medium_term', 'long_term']).optional(),
  })
  .strict();

export type PublicSharePatch = z.infer<typeof publicSharePatchSchema>;

/**
 * Generates a high-entropy 32-byte (43-char base64url) revocable share token.
 */
export function generateShareToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export async function getPublicShareByUserId(userId: string): Promise<PublicShareRow | null> {
  const db = getDbClient();
  const { data, error } = await db
    .from('public_shares')
    .select(SHARE_COLUMNS)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to read public share config: ${error.message}`);
  }

  return (data as PublicShareRow | null) ?? null;
}

export async function getOrCreatePublicShare(userId: string): Promise<PublicShareRow> {
  const existing = await getPublicShareByUserId(userId);
  if (existing) return existing;

  const db = getDbClient();
  const { data, error } = await db
    .from('public_shares')
    .insert({
      user_id: userId,
      enabled: false,
      share_token: generateShareToken(),
    })
    .select(SHARE_COLUMNS)
    .single();

  if (error || !data) {
    // Handle concurrent insert race gracefully
    const retry = await getPublicShareByUserId(userId);
    if (retry) return retry;
    throw new Error(`Failed to create public share config: ${error?.message ?? 'unknown error'}`);
  }

  return data as PublicShareRow;
}

/**
 * Looks up an enabled public share by its high-entropy token.
 * Validates token format before touching Postgres (SB-1, SB-14).
 */
export async function getEnabledPublicShareByToken(token: string): Promise<PublicShareRow | null> {
  if (!SHARE_TOKEN_REGEX.test(token)) {
    return null;
  }

  if (getEnv().isMockSpotify) {
    return null;
  }

  const db = getDbClient();
  const { data, error } = await db
    .from('public_shares')
    .select(SHARE_COLUMNS)
    .eq('share_token', token)
    .eq('enabled', true)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to look up public share by token: ${error.message}`);
  }

  return (data as PublicShareRow | null) ?? null;
}

export async function updatePublicShare(
  userId: string,
  input: PublicSharePatch
): Promise<PublicShareRow> {
  const parsed = publicSharePatchSchema.parse(input);
  await getOrCreatePublicShare(userId);

  const patch: Record<string, unknown> = { ...parsed };
  if (parsed.headline !== undefined) {
    patch.headline =
      parsed.headline === null ? null : sanitizeSingleLine(parsed.headline, 120) || null;
  }

  const db = getDbClient();
  const { data, error } = await db
    .from('public_shares')
    .update(patch)
    .eq('user_id', userId)
    .select(SHARE_COLUMNS)
    .single();

  if (error || !data) {
    throw new Error(`Failed to update public share config: ${error?.message ?? 'unknown error'}`);
  }

  return data as PublicShareRow;
}

export async function rotatePublicShareToken(userId: string): Promise<PublicShareRow> {
  await getOrCreatePublicShare(userId);
  const db = getDbClient();
  const { data, error } = await db
    .from('public_shares')
    .update({ share_token: generateShareToken() })
    .eq('user_id', userId)
    .select(SHARE_COLUMNS)
    .single();

  if (error || !data) {
    throw new Error(`Failed to rotate public share token: ${error?.message ?? 'unknown error'}`);
  }

  return data as PublicShareRow;
}
