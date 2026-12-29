'use client';

import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query/keys';
import { fetchIsSavedBatched } from '@/lib/query/useSaved';

/**
 * Subscribes reactively to saved status for a list of Spotify URIs using the
 * batched `/api/library/contains` fetcher (50ms window, ≤40 URIs per request).
 */
export function useSavedMap(
  uris: readonly string[],
  enabled = true
): Record<string, boolean> {
  const uniqueUris = useMemo(
    () => Array.from(new Set(uris.filter((u) => Boolean(u && u.trim())))),
    [uris]
  );

  const results = useQueries({
    queries: uniqueUris.map((uri) => ({
      queryKey: queryKeys.library.contains(uri),
      queryFn: () => fetchIsSavedBatched(uri),
      enabled,
      staleTime: 60_000,
    })),
  });

  return useMemo(() => {
    const map: Record<string, boolean> = {};
    uniqueUris.forEach((uri, idx) => {
      map[uri] = Boolean(results[idx]?.data);
    });
    return map;
  }, [uniqueUris, results]);
}
