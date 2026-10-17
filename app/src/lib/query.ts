import { MutationCache, QueryClient } from '@tanstack/react-query';

import { ApiError } from '@/api/client';
import { track, type Props } from '@/lib/analytics';

// Retry gently: every request counts against the team's shared rate limit.
// Every mutation names its analytics event in `meta`; success logs it, failure logs action_failed.
// A module of its own so notification actions, which can run without the React tree, share it.
export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
  mutationCache: new MutationCache({
    onSuccess: (_data, vars, _ctx, m) => {
      const meta = m.meta;
      if (!meta) return;
      track(meta.event, meta.props ? (meta.props as (v: unknown) => Props)(vars) : undefined);
    },
    onError: (e, _vars, _ctx, m) => {
      if (!m.meta) return;
      track('action_failed', {
        action: m.meta.event,
        status: e instanceof ApiError ? e.status : null,
        code: e instanceof ApiError ? e.code : e.name,
      });
    },
  }),
});
