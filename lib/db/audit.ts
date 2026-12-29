import 'server-only';
import { getDbClient, toPgBytea } from '@/lib/db/client';
import type { AuditEventType } from '@/lib/db/types';
import { getEnv } from '@/lib/env';
import { log, redact } from '@/lib/log';

export interface AuditContext {
  userId?: string | null;
  ipHash?: Buffer | null;
  metadata?: Record<string, unknown>;
}

/**
 * Writes a redacted security audit event to `audit_events`.
 * Never throws to callers if audit logging transiently fails; emits structured error log instead.
 */
export async function audit(eventType: AuditEventType, ctx: AuditContext = {}): Promise<void> {
  const safeMetadata = ctx.metadata ? redact(ctx.metadata) : {};

  if (getEnv().isMockSpotify) {
    log.info('audit_mock', { eventType, metadata: safeMetadata });
    return;
  }

  try {
    const db = getDbClient();
    const { error } = await db.from('audit_events').insert({
      user_id: ctx.userId ?? null,
      event_type: eventType,
      ip_hash: ctx.ipHash ? toPgBytea(ctx.ipHash) : null,
      metadata: safeMetadata,
    });

    if (error) {
      log.error('audit_insert_failed', { eventType, error: error.message });
    }
  } catch (err) {
    log.error('audit_insert_exception', {
      eventType,
      error: err instanceof Error ? err.message : 'unknown',
    });
  }
}
