import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/auth/require-user';
import { getShow } from '@/lib/spotify/endpoints/catalog';
import { SpotifyApiError } from '@/lib/spotify/errors';
import { isSpotifyId } from '@/lib/spotify/ids';
import { ShowDetailClient } from '@/app/(app)/show/[id]/_components/ShowDetailClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'show — wjs / spotify',
  robots: { index: false, follow: false },
};

interface ShowPageProps {
  params: Promise<{ id: string }>;
}

export default async function ShowDetailPage({ params }: ShowPageProps) {
  const { id } = await params;
  if (!isSpotifyId(id)) {
    notFound();
  }

  const ctx = await requirePageUser(`/show/${id}`);

  let show;
  try {
    show = await getShow(ctx.userId, id);
  } catch (err) {
    if (err instanceof SpotifyApiError && err.code === 'not_found') {
      notFound();
    }
    throw err;
  }

  return <ShowDetailClient show={show} />;
}
