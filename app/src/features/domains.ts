import { withReq } from '@/api/client';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

import { getDomain, verifyDomain, type DomainStatus, type RecordStatus } from '@/api/resend';
import { useDomains } from '@/features/overview';
import type { Palette } from '@/theme/tokens';

export { useDomains };

export function domainColors(t: Palette, s: DomainStatus | RecordStatus) {
  if (s === 'verified') return { fg: t.ok, bg: t.okBg };
  if (s === 'not_started') return { fg: t.neutral, bg: t.fill };
  return { fg: t.warn, bg: t.warnBg };
}

// Still waiting on DNS: worth checking again while the screen is open.
const inProgress = (s?: DomainStatus) => s === 'pending' || s === 'partially_verified';

export function useDomain(id: string | undefined) {
  return useQuery({
    queryKey: ['domain', id],
    enabled: !!id,
    staleTime: 30_000,
    queryFn: ({ signal }) => withReq({ signal }, () => getDomain(id!)),
    refetchInterval: (q) => (inProgress(q.state.data?.status) ? 30_000 : false),
  });
}

// Records of the domains that are not verified yet, so the list can show what is missing. Only the
// first few load on their own, behind anything the user is waiting on; the rest load when expanded.
export const UNVERIFIED_PRELOAD = 3;

export function useUnverifiedDetails(ids: string[]) {
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: ['domain', id],
      staleTime: 30_000,
      queryFn: ({ signal }: { signal: AbortSignal }) => withReq({ signal, priority: 'background' }, () => getDomain(id)),
    })),
  });
}

export function useVerifyDomain() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'domain_verify_requested' },
    mutationFn: (id: string) => verifyDomain(id),
    onSuccess: (_r, id) => {
      // Verification runs in the background at Resend; the new status shows up on the next fetch.
      qc.setQueryData(['domain', id], (d: object | undefined) => d && { ...d, status: 'pending' });
      qc.invalidateQueries({ queryKey: ['domains'] });
      setTimeout(() => qc.invalidateQueries({ queryKey: ['domain', id] }), 5_000);
    },
  });
}
