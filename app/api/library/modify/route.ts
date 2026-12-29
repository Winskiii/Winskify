import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { modifyLibrary } from '@/lib/spotify/endpoints/library';
import {
  enforceRateLimit,
  jsonNoStore,
  parseJsonBody,
  requireMutatingUser,
  toErrorResponse,
} from '@/lib/spotify/errors';
import { spotifyUriSchema } from '@/lib/spotify/ids';

export const dynamic = 'force-dynamic';

const bodySchema = z
  .object({
    op: z.enum(['save', 'remove']),
    uris: z.array(spotifyUriSchema).min(1).max(40),
  })
  .strict();

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireMutatingUser(request, '/api/library/modify');
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/library/modify',
    });

    const raw = await parseJsonBody(request);
    const { op, uris } = bodySchema.parse(raw);
    const result = await modifyLibrary(ctx.userId, op, uris);
    return jsonNoStore(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}
