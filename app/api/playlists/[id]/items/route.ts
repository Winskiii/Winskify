import type { NextRequest } from 'next/server';
import {
  addPlaylistItems,
  addPlaylistItemsSchema,
  removePlaylistItems,
  removePlaylistItemsSchema,
  reorderPlaylistItems,
  reorderPlaylistItemsSchema,
} from '@/lib/spotify/endpoints/playlists';
import {
  enforceRateLimit,
  jsonNoStore,
  parseJsonBody,
  requireMutatingUser,
  toErrorResponse,
} from '@/lib/spotify/errors';
import { spotifyIdSchema } from '@/lib/spotify/ids';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireMutatingUser(request, '/api/playlists/[id]/items');
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/playlists/[id]/items',
    });

    const { id: rawId } = await context.params;
    const playlistId = spotifyIdSchema.parse(rawId);

    const raw = await parseJsonBody(request);
    const input = addPlaylistItemsSchema.parse(raw);
    const result = await addPlaylistItems(ctx.userId, playlistId, input);
    return jsonNoStore(result, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireMutatingUser(request, '/api/playlists/[id]/items');
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/playlists/[id]/items',
    });

    const { id: rawId } = await context.params;
    const playlistId = spotifyIdSchema.parse(rawId);

    const raw = await parseJsonBody(request);
    const input = removePlaylistItemsSchema.parse(raw);
    const result = await removePlaylistItems(ctx.userId, playlistId, input);
    return jsonNoStore(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireMutatingUser(request, '/api/playlists/[id]/items');
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/playlists/[id]/items',
    });

    const { id: rawId } = await context.params;
    const playlistId = spotifyIdSchema.parse(rawId);

    const raw = await parseJsonBody(request);
    const input = reorderPlaylistItemsSchema.parse(raw);
    const result = await reorderPlaylistItems(ctx.userId, playlistId, input);
    return jsonNoStore(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}
