import { NextResponse, type NextRequest } from 'next/server';
import { getDbClient } from '@/lib/db/client';
import { getEnv } from '@/lib/env';
import { log } from '@/lib/log';
import { timingSafeEqualStr } from '@/lib/security';
import { jsonNoStore } from '@/lib/spotify/errors';

export const dynamic = 'force-dynamic';

/**
 * Daily retention cleanup job invoked by Vercel Cron (TRD §15, SB-10 & SB-12).
 * Fails closed with 500 if CRON_SECRET is unset in production, and requires
 * constant-time Bearer token match.
 */
export async function GET(request: NextRequest) {
  const isProd = process.env.NODE_ENV === 'production';
  const configuredSecret = process.env.CRON_SECRET;

  if (isProd && (!configuredSecret || configuredSecret.length < 16)) {
    log.error('cron_secret_unset_in_production');
    return NextResponse.json(
      { error: 'upstream', message: 'Cron configuration error' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let expectedSecret: string;
  try {
    expectedSecret = configuredSecret || getEnv().CRON_SECRET;
  } catch {
    return NextResponse.json(
      { error: 'upstream', message: 'Cron configuration error' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const authHeader = request.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return NextResponse.json(
      { error: 'unauthenticated' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const providedToken = authHeader.slice('Bearer '.length).trim();
  if (!providedToken || !timingSafeEqualStr(providedToken, expectedSecret)) {
    return NextResponse.json(
      { error: 'unauthenticated' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const db = getDbClient();
    const { data, error } = await db.rpc('purge_expired');
    if (error) {
      log.error('cron_purge_expired_failed', { error: error.message });
      return NextResponse.json(
        { error: 'upstream', message: 'Cleanup failed' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // Also purge archived listening_history older than 400 days (silently skipped if table not migrated)
    let purgedHistory = 0;
    try {
      const cutoffIso = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000).toISOString();
      const { data: deletedRows } = await db
        .from('listening_history')
        .delete()
        .lt('played_at', cutoffIso)
        .select('played_at');
      purgedHistory = Array.isArray(deletedRows) ? deletedRows.length : 0;
    } catch {
      // Optional table — ignore if not yet created
    }

    return jsonNoStore({
      ok: true,
      purged: {
        ...(typeof data === 'object' && data !== null ? data : {}),
        listening_history: purgedHistory,
      },
    });
  } catch (err) {
    log.error('cron_purge_expired_exception', {
      error: err instanceof Error ? err.message : 'unknown',
    });
    return NextResponse.json(
      { error: 'upstream', message: 'Cleanup failed' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
