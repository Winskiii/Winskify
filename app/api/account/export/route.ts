import { NextResponse, type NextRequest } from 'next/server';
import { requireUser } from '@/lib/auth/require-user';
import { exportUserData } from '@/lib/db/account';
import { audit } from '@/lib/db/audit';
import { getClientIp, hashIp, sanitizeSingleLine } from '@/lib/security';
import { enforceRateLimit, toErrorResponse } from '@/lib/spotify/errors';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireUser();
    const ipHash = hashIp(getClientIp(request.headers));

    await enforceRateLimit('account:export', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      ipHash,
      route: '/api/account/export',
    });

    const payload = await exportUserData(ctx.userId);
    await audit('data_exported', {
      userId: ctx.userId,
      ipHash,
    });

    const dateStr = new Date().toISOString().slice(0, 10);
    const filename = sanitizeSingleLine(`wjs-spotify-export-${dateStr}.json`, 80);

    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
