import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth/require-user';
import { getCapabilities } from '@/lib/db/capabilities';
import {
  LibraryClient,
  type LibraryTab,
} from '@/app/(app)/library/_components/LibraryClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'library — wjs / spotify',
  robots: { index: false, follow: false },
};

interface LibraryPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const VALID_TABS = new Set<LibraryTab>([
  'tracks',
  'albums',
  'artists',
  'shows',
  'episodes',
  'audiobooks',
]);

export default async function LibraryPage({ searchParams }: LibraryPageProps) {
  await requirePageUser('/library');
  const [sp, capabilities] = await Promise.all([searchParams, getCapabilities()]);

  const rawTab = typeof sp.tab === 'string' ? sp.tab : 'tracks';
  const initialTab: LibraryTab = VALID_TABS.has(rawTab as LibraryTab)
    ? (rawTab as LibraryTab)
    : 'tracks';

  return <LibraryClient initialTab={initialTab} capabilities={capabilities} />;
}
