import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getEnv } from '@/lib/env';

let cachedAdminClient: SupabaseClient | null = null;

/**
 * Single server-only Supabase admin client using the service-role key.
 * RLS is enabled + forced with zero policies on every table; only server code touches DB.
 */
export function getDbClient(): SupabaseClient {
  if (cachedAdminClient) return cachedAdminClient;

  const env = getEnv();
  cachedAdminClient = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  return cachedAdminClient;
}

/**
 * Encodes a Node Buffer as a Postgres hex-escaped bytea literal (`\x...`) for PostgREST.
 */
export function toPgBytea(buf: Buffer): string {
  return `\\x${buf.toString('hex')}`;
}

export function resetDbClientForTest(): void {
  cachedAdminClient = null;
}
