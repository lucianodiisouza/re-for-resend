import { withReq } from '@/api/client';
import { useQuery } from '@tanstack/react-query';

import { getUsage } from '@/api/resend';

// Plan limits and usage (GET /usage). Limits barely change and "used" moves with every send, so a few
// minutes of cache is plenty; pull to refresh gets the current numbers.
export function useUsage() {
  return useQuery({ queryKey: ['usage'], staleTime: 5 * 60_000, queryFn: ({ signal }) => withReq({ signal }, getUsage) });
}

// "1000ms" → requests per second, the way the dashboard shows the rate limit.
export function perSecond(r: { limit: number; duration: string }) {
  const ms = Number(r.duration.replace(/ms$/, ''));
  return Number.isFinite(ms) && ms > 0 ? Math.round((r.limit * 1000) / ms) : r.limit;
}
