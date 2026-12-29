import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getClearCookieOptions, getSessionCookieName } from '@/lib/auth/cookies';
import { requireUser } from '@/lib/auth/require-user';
import { audit } from '@/lib/db/audit';
import { listSessions, revokeAll, revokeSession } from '@/lib/db/sessions';
import { getClientIp, hashIp } from '@/lib/security';
import {
  SpotifyApiError,
  enforceRateLimit,
  jsonNoStore,
  parseJsonBody,
  requireMutatingUser,
  toErrorResponse,
} from '@/lib/spotify/errors';
import { uuidSchema } from '@/lib/spotify/ids';
import type { SessionInfoDto } from '@/lib/types/spotify-dto';

export const dynamic = 'force-dynamic';

const deleteBodySchema = z
  .object({
    sessionId: uuidSchema.optional(),
    allOther: z.boolean().optional(),
    all: z.boolean().optional(),
  })
  .strict()
  .refine(
    (v) => Boolean(v.sessionId) || v.allOther === true || v.all === true,
    'Specify sessionId, allOther, or all'
  );

export async function GET() {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('read', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/account/sessions',
    });

    const rows = await listSessions(ctx.userId);
    const sessions: SessionInfoDto[] = rows.map((row) => ({
      id: row.id,
      deviceLabel: row.device_label,
      createdAt: row.created_at,
      lastSeenAt: row.last_seen_at,
      idleExpiresAt: row.idle_expires_at,
      absoluteExpiresAt: row.absolute_expires_at,
      isCurrent: row.id === ctx.sessionId,
    }));

    return jsonNoStore({ sessions });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const ctx = await requireMutatingUser(request, '/api/account/sessions');
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/account/sessions',
    });

    const raw = await parseJsonBody(request);
    const input = deleteBodySchema.parse(raw);
    const ipHash = hashIp(getClientIp(request.headers));

    if (input.all === true) {
      const revokedCount = await revokeAll(ctx.userId);
      await audit('sessions_revoked_all', {
        userId: ctx.userId,
        ipHash,
        metadata: { scope: 'all', count: revokedCount },
      });
      const response = jsonNoStore({ revokedCount, clearedCurrent: true });
      response.cookies.set(getSessionCookieName(), '', getClearCookieOptions());
      return response;
    }

    if (input.allOther === true) {
      const revokedCount = await revokeAll(ctx.userId, ctx.sessionId);
      await audit('sessions_revoked_all', {
        userId: ctx.userId,
        ipHash,
        metadata: { scope: 'all_other', count: revokedCount },
      });
      return jsonNoStore({ revokedCount, clearedCurrent: false });
    }

    if (input.sessionId) {
      // Scoped by BOTH userId and sessionId in DB repo (IDOR defense, SB-17)
      const revoked = await revokeSession(ctx.userId, input.sessionId);
      if (!revoked) {
        throw new SpotifyApiError('not_found', 404, 'Session not found');
      }
      await audit('session_revoked', {
        userId: ctx.userId,
        ipHash,
        metadata: { session_id: input.sessionId },
      });
      const clearedCurrent = input.sessionId === ctx.sessionId;
      const response = jsonNoStore({ revokedCount: 1, clearedCurrent });
      if (clearedCurrent) {
        response.cookies.set(getSessionCookieName(), '', getClearCookieOptions());
      }
      return response;
    }

    throw new SpotifyApiError('validation', 400, 'Invalid session revocation request');
  } catch (err) {
    return toErrorResponse(err);
  }
}
