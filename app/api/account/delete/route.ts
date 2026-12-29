import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getClearCookieOptions, getSessionCookieName } from '@/lib/auth/cookies';
import { deleteUserData } from '@/lib/db/account';
import { getClientIp, hashIp } from '@/lib/security';
import {
  enforceRateLimit,
  jsonNoStore,
  parseJsonBody,
  requireMutatingUser,
  toErrorResponse,
} from '@/lib/spotify/errors';

export const dynamic = 'force-dynamic';

const deleteAccountSchema = z
  .object({
    confirmation: z.literal('delete'),
  })
  .strict();

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireMutatingUser(request, '/api/account/delete');
    const ipHash = hashIp(getClientIp(request.headers));

    await enforceRateLimit('account:delete', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      ipHash,
      route: '/api/account/delete',
    });

    const raw = await parseJsonBody(request);
    deleteAccountSchema.parse(raw);

    // Cascades credentials, sessions, preferences, snapshots, public_shares,
    // and writes anonymized `account_deleted` audit event inside Postgres RPC.
    await deleteUserData(ctx.userId);

    const response = jsonNoStore({ deleted: true });
    response.cookies.set(getSessionCookieName(), '', getClearCookieOptions());
    return response;
  } catch (err) {
    return toErrorResponse(err);
  }
}
