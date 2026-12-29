import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth/require-user';
import {
  SearchClient,
  type SearchFilterType,
} from '@/app/(app)/search/_components/SearchClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'search — wjs / spotify',
  robots: { index: false, follow: false },
};

interface SearchPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const VALID_TYPES = new Set<SearchFilterType>([
  'all',
  'track',
  'artist',
  'album',
  'playlist',
  'show',
  'episode',
  'audiobook',
]);

export default async function SearchPage({ searchParams }: SearchPageProps) {
  await requirePageUser('/search');
  const sp = await searchParams;

  const initialQuery = typeof sp.q === 'string' ? sp.q.slice(0, 100) : '';
  const rawType = typeof sp.type === 'string' ? sp.type : 'all';
  const initialType: SearchFilterType = VALID_TYPES.has(rawType as SearchFilterType)
    ? (rawType as SearchFilterType)
    : 'all';

  return <SearchClient initialQuery={initialQuery} initialType={initialType} />;
}
