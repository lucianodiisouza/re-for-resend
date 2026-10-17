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
    queryFn: () => getDomain(id!),
    refetchInterval: (q) => (inProgress(q.state.data?.status) ? 30_000 : false),
  });
}

// Records of every domain that is not verified yet, so the list can show what is missing.
export function useUnverifiedDetails(ids: string[]) {
  return useQueries({
    queries: ids.map((id) => ({ queryKey: ['domain', id], staleTime: 30_000, queryFn: () => getDomain(id) })),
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
