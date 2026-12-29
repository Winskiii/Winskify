import type { NextRequest } from 'next/server';
import { audit } from '@/lib/db/audit';
import { MAX_RAW_COVER_BYTES, processPlaylistCover } from '@/lib/image/cover';
import { getClientIp, hashIp } from '@/lib/security';
import {
  assertPlaylistOwnership,
  uploadPlaylistCover,
} from '@/lib/spotify/endpoints/playlists';
import {
  SpotifyApiError,
  enforceRateLimit,
  jsonNoStore,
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
    const ctx = await requireMutatingUser(request, '/api/playlists/[id]/cover');
    await enforceRateLimit('cover', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/playlists/[id]/cover',
    });

    const { id: rawId } = await context.params;
    const playlistId = spotifyIdSchema.parse(rawId);

    // Check ownership BEFORE decoding or uploading cover image
    await assertPlaylistOwnership(ctx.userId, playlistId);

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw new SpotifyApiError('validation', 400, 'Expected multipart/form-data');
    }

    const file = formData.get('file');
    if (!(file instanceof Blob)) {
      throw new SpotifyApiError('validation', 400, 'Missing cover image file');
    }

    if (file.size === 0) {
      throw new SpotifyApiError('validation', 400, 'Cover image file is empty');
    }

    if (file.size > MAX_RAW_COVER_BYTES) {
      throw new SpotifyApiError('payload_too_large', 413, 'Image exceeds 4 MB maximum size');
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const processed = await processPlaylistCover(buffer);

    await uploadPlaylistCover(ctx.userId, playlistId, processed.base64);

    const ipHash = hashIp(getClientIp(request.headers));
    await audit('playlist_cover_uploaded', {
      userId: ctx.userId,
      ipHash,
      metadata: {
        playlist_id: playlistId,
        base64_bytes: processed.base64Bytes,
        quality: processed.quality,
      },
    });

    return jsonNoStore({
      ok: true,
      width: processed.width,
      height: processed.height,
      quality: processed.quality,
      base64Bytes: processed.base64Bytes,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
