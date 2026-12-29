import 'server-only';
import { getDbClient } from '@/lib/db/client';
import type { TimeRange, TopItemSnapshot } from '@/lib/db/types';

const SNAPSHOT_COLUMNS = 'id, user_id, item_type, time_range, captured_on, items';

export async function upsertSnapshot(
  userId: string,
  itemType: 'track' | 'artist',
  timeRange: TimeRange,
  items: Array<{ id: string; rank: number }>,
  capturedOn?: string
): Promise<TopItemSnapshot> {
  const db = getDbClient();
  const dateStr = capturedOn ?? new Date().toISOString().slice(0, 10);
  const trimmed = items.slice(0, 50).map((item, idx) => ({
    id: item.id,
    rank: item.rank ?? idx + 1,
  }));

  const { data, error } = await db
    .from('top_item_snapshots')
    .upsert(
      {
        user_id: userId,
        item_type: itemType,
        time_range: timeRange,
        captured_on: dateStr,
        items: trimmed,
      },
      { onConflict: 'user_id,item_type,time_range,captured_on' }
    )
    .select(SNAPSHOT_COLUMNS)
    .single();

  if (error || !data) {
    throw new Error(`Failed to upsert snapshot: ${error?.message ?? 'unknown error'}`);
  }

  return data as TopItemSnapshot;
}

export async function getNearestSnapshot(
  userId: string,
  itemType: 'track' | 'artist',
  timeRange: TimeRange,
  olderThanDays = 7
): Promise<TopItemSnapshot | null> {
  const db = getDbClient();
  const cutoff = new Date(Date.now() - olderThanDays * 86_400_000).toISOString().slice(0, 10);

  const { data, error } = await db
    .from('top_item_snapshots')
    .select(SNAPSHOT_COLUMNS)
    .eq('user_id', userId)
    .eq('item_type', itemType)
    .eq('time_range', timeRange)
    .lte('captured_on', cutoff)
    .order('captured_on', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to read nearest snapshot: ${error.message}`);
  }

  return (data as TopItemSnapshot | null) ?? null;
}

export async function hasSnapshotToday(
  userId: string,
  itemType: 'track' | 'artist',
  timeRange: TimeRange
): Promise<boolean> {
  const db = getDbClient();
  const today = new Date().toISOString().slice(0, 10);
  const { data, error } = await db
    .from('top_item_snapshots')
    .select('id')
    .eq('user_id', userId)
    .eq('item_type', itemType)
    .eq('time_range', timeRange)
    .eq('captured_on', today)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to check today snapshot: ${error.message}`);
  }

  return Boolean(data);
}

export async function listSnapshots(userId: string): Promise<TopItemSnapshot[]> {
  const db = getDbClient();
  const { data, error } = await db
    .from('top_item_snapshots')
    .select(SNAPSHOT_COLUMNS)
    .eq('user_id', userId)
    .order('captured_on', { ascending: false });

  if (error) {
    throw new Error(`Failed to list snapshots: ${error.message}`);
  }

  return (data as TopItemSnapshot[]) ?? [];
}

export async function deleteSnapshots(userId: string): Promise<void> {
  const db = getDbClient();
  const { error } = await db.from('top_item_snapshots').delete().eq('user_id', userId);
  if (error) {
    throw new Error(`Failed to delete snapshots: ${error.message}`);
  }
}
