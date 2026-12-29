import { setupServer } from 'msw/node';
import { defaultSpotifyHandlers } from '@/tests/mocks/spotify/handlers';

export const spotifyMockServer = setupServer(...defaultSpotifyHandlers);
