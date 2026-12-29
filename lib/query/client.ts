import { QueryClient } from '@tanstack/react-query';
import { ApiClientError } from '@/lib/query/api';

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 45_000,
        gcTime: 10 * 60_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          if (error instanceof ApiClientError) {
            if (
              error.code === 'unauthenticated' ||
              error.code === 'reauth_required' ||
              error.code === 'forbidden' ||
              error.code === 'forbidden_tier' ||
              error.code === 'premium_required' ||
              error.code === 'not_found' ||
              error.code === 'validation'
            ) {
              return false;
            }
            if (error.status >= 400 && error.status < 500 && error.status !== 429) {
              return false;
            }
          }
          return failureCount < 1;
        },
      },
      mutations: {
        retry: false,
      },
    },
  });
}

let browserQueryClient: QueryClient | undefined;

export function getQueryClient(): QueryClient {
  if (typeof window === 'undefined') {
    return createQueryClient();
  }
  if (!browserQueryClient) {
    browserQueryClient = createQueryClient();
  }
  return browserQueryClient;
}
