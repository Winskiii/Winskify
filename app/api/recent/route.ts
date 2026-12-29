import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/require-user';
import { getRecentlyPlayed } from '@/lib/spotify/endpoints/recent';
import { enforceRateLimit, jsonNoStore, toErrorResponse } from '@/lib/spotify/errors';

export const dynamic = 'force-dynamic';

const querySchema = z
  .object({
    before: z
      .string()
      .regex(/^\d{1,16}$/, 'Invalid cursor')
      .optional(),
    limit: z.coerce.number().int().min(1).max(50).default(50),
  })
  .strict();

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('read', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/recent',
    });

    const rawParams: Record<string, string> = {};
    request.nextUrl.searchParams.forEach((value, key) => {
      rawParams[key] = value;
    });

    const parsed = querySchema.parse(rawParams);
    const result = await getRecentlyPlayed(ctx.userId, parsed);
    return jsonNoStore(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}
