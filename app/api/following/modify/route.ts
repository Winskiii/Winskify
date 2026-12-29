import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { modifyFollow } from '@/lib/spotify/endpoints/follow';
import {
  enforceRateLimit,
  jsonNoStore,
  parseJsonBody,
  requireMutatingUser,
  toErrorResponse,
} from '@/lib/spotify/errors';
import { spotifyIdSchema, spotifyUserIdSchema } from '@/lib/spotify/ids';

export const dynamic = 'force-dynamic';

const bodySchema = z.discriminatedUnion('targetType', [
  z
    .object({
      op: z.enum(['follow', 'unfollow']),
      targetType: z.literal('artist'),
      ids: z.array(spotifyIdSchema).min(1).max(50),
    })
    .strict(),
  z
    .object({
      op: z.enum(['follow', 'unfollow']),
      targetType: z.literal('user'),
      ids: z.array(spotifyUserIdSchema).min(1).max(50),
    })
    .strict(),
  z
    .object({
      op: z.enum(['follow', 'unfollow']),
      targetType: z.literal('playlist'),
      ids: z.array(spotifyIdSchema).min(1).max(10),
    })
    .strict(),
]);

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireMutatingUser(request, '/api/following/modify');
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/following/modify',
    });

    const raw = await parseJsonBody(request);
    const parsed = bodySchema.parse(raw);
    const result = await modifyFollow(ctx.userId, parsed.op, parsed.targetType, parsed.ids);
    return jsonNoStore(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}
