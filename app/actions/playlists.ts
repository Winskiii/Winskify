'use server';

import { ZodError } from 'zod';
import { ForbiddenUserError, UnauthenticatedError, requireUser } from '@/lib/auth/require-user';
import { ReauthRequiredError } from '@/lib/auth/tokens';
import { audit } from '@/lib/db/audit';
import {
  addPlaylistItems,
  addPlaylistItemsSchema,
  createPlaylist,
  createPlaylistSchema,
  removePlaylistItems,
  removePlaylistItemsSchema,
  reorderPlaylistItems,
  reorderPlaylistItemsSchema,
  updatePlaylistDetails,
  updatePlaylistDetailsSchema,
  type AddPlaylistItemsInput,
  type CreatePlaylistInput,
  type RemovePlaylistItemsInput,
  type ReorderPlaylistItemsInput,
  type UpdatePlaylistDetailsInput,
} from '@/lib/spotify/endpoints/playlists';
import { SpotifyApiError, enforceRateLimit } from '@/lib/spotify/errors';
import { spotifyIdSchema } from '@/lib/spotify/ids';
import type { ApiErrorCode, PlaylistSummaryDto } from '@/lib/types/spotify-dto';

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ApiErrorCode; message?: string; retryAfterSeconds?: number };

function mapActionError(err: unknown): {
  ok: false;
  error: ApiErrorCode;
  message?: string;
  retryAfterSeconds?: number;
} {
  if (err instanceof SpotifyApiError) {
    return {
      ok: false,
      error: err.code,
      message: err.message,
      retryAfterSeconds: err.retryAfterSeconds,
    };
  }
  if (err instanceof UnauthenticatedError) return { ok: false, error: 'unauthenticated' };
  if (err instanceof ReauthRequiredError) return { ok: false, error: 'reauth_required' };
  if (err instanceof ForbiddenUserError) return { ok: false, error: 'forbidden' };
  if (err instanceof ZodError) return { ok: false, error: 'validation' };
  return { ok: false, error: 'upstream' };
}

export async function createPlaylistAction(
  input: CreatePlaylistInput
): Promise<ActionResult<PlaylistSummaryDto>> {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: 'action:createPlaylist',
    });

    const parsed = createPlaylistSchema.parse(input);
    const created = await createPlaylist(ctx.userId, parsed);
    await audit('playlist_created', {
      userId: ctx.userId,
      metadata: { playlist_id: created.id },
    });
    return { ok: true, data: created };
  } catch (err) {
    return mapActionError(err);
  }
}

export async function updatePlaylistDetailsAction(
  playlistId: string,
  input: UpdatePlaylistDetailsInput
): Promise<ActionResult<{ updated: true }>> {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: 'action:updatePlaylistDetails',
    });

    const validId = spotifyIdSchema.parse(playlistId);
    const parsed = updatePlaylistDetailsSchema.parse(input);
    await updatePlaylistDetails(ctx.userId, validId, parsed);
    return { ok: true, data: { updated: true } };
  } catch (err) {
    return mapActionError(err);
  }
}

export async function addPlaylistItemsAction(
  playlistId: string,
  input: AddPlaylistItemsInput
): Promise<ActionResult<{ snapshotId: string }>> {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: 'action:addPlaylistItems',
    });

    const validId = spotifyIdSchema.parse(playlistId);
    const parsed = addPlaylistItemsSchema.parse(input);
    const res = await addPlaylistItems(ctx.userId, validId, parsed);
    return { ok: true, data: res };
  } catch (err) {
    return mapActionError(err);
  }
}

export async function removePlaylistItemsAction(
  playlistId: string,
  input: RemovePlaylistItemsInput
): Promise<ActionResult<{ snapshotId: string }>> {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: 'action:removePlaylistItems',
    });

    const validId = spotifyIdSchema.parse(playlistId);
    const parsed = removePlaylistItemsSchema.parse(input);
    const res = await removePlaylistItems(ctx.userId, validId, parsed);
    return { ok: true, data: res };
  } catch (err) {
    return mapActionError(err);
  }
}

export async function reorderPlaylistItemsAction(
  playlistId: string,
  input: ReorderPlaylistItemsInput
): Promise<ActionResult<{ snapshotId: string }>> {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: 'action:reorderPlaylistItems',
    });

    const validId = spotifyIdSchema.parse(playlistId);
    const parsed = reorderPlaylistItemsSchema.parse(input);
    const res = await reorderPlaylistItems(ctx.userId, validId, parsed);
    return { ok: true, data: res };
  } catch (err) {
    return mapActionError(err);
  }
}
