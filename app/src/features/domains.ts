import { ApiError, withReq } from '@/api/client';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  claimDomain,
  enableForge,
  getDomain,
  getDomainClaim,
  updateDomain,
  verifyDomain,
  verifyDomainClaim,
  verifyForge,
  type DnsRecord,
  type DomainClaim,
  type DomainClaimStatus,
  type DomainDetail,
  type DomainPatch,
  type DomainStatus,
  type RecordStatus,
} from '@/api/resend';
import { useDomains } from '@/features/overview';
import { prefs } from '@/lib/storage';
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
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        withReq({ signal, priority: 'background' }, () => getDomain(id)),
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

// ---- Settings (PATCH): TLS, tracking subdomain, sending/receiving

// Retrieve Domain doesn't document `tls`, so the last value set from this device is kept as a hint.
const tlsKey = (id: string) => `domain.tls.${id}`;
export const knownTls = (d: DomainDetail) => d.tls ?? (prefs.get(tlsKey(d.id)) as DomainDetail['tls'] | null) ?? null;

export function useDomainSettings() {
  const qc = useQueryClient();
  return useMutation({
    meta: {
      event: 'domain_settings_changed',
      props: (v: DomainPatch) => ({
        fields: Object.keys(v)
          .filter((k) => k !== 'id')
          .join(','),
        tls: v.tls ?? null,
        sending: v.capabilities?.sending ?? null,
        receiving: v.capabilities?.receiving ?? null,
      }),
    },
    mutationFn: ({ id, ...body }: DomainPatch & { id: string }) => updateDomain(id, body),
    onSuccess: (_r, { id, ...body }) => {
      if (body.tls) prefs.set(tlsKey(id), body.tls);
      qc.setQueryData(['domain', id], (d: DomainDetail | undefined) =>
        d
          ? {
              ...d,
              ...body,
              capabilities: body.capabilities ? { ...d.capabilities, ...body.capabilities } : d.capabilities,
            }
          : d,
      );
    },
    // New capabilities and a new tracking subdomain add DNS records; the next fetch brings them.
    onSettled: (_r, _e, { id }) => {
      qc.invalidateQueries({ queryKey: ['domain', id] });
      qc.invalidateQueries({ queryKey: ['domains'] });
    },
  });
}

// ---- Claim: take over a domain verified on another team

// Create Domain answers 403 validation_error "The example.com domain has been registered already" in
// that case (https://resend.com/docs/api-reference/errors). The error name is shared with other 403s,
// so the message is the only signal; the match also takes rewordings ("already registered", "already
// in use"). A wrong guess costs little: the claim endpoint itself refuses a domain it can't claim.
export const isRegisteredElsewhere = (e: unknown) =>
  e instanceof ApiError &&
  e.status === 403 &&
  /registered already|already (been )?(registered|in use|taken|verified)/i.test(e.message);

export const claimOpen = (s?: DomainClaimStatus) => s === 'pending' || s === 'verified' || s === 'blocked';
export const claimDone = (s?: DomainClaimStatus) => s === 'completed';

// Only domains not verified yet can be a claim placeholder; a domain that never had a claim answers 404.
export function useDomainClaim(id: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['domain-claim', id],
    enabled: !!id && enabled,
    staleTime: 30_000,
    // Only network errors and 5xx are worth trying again; any 4xx (429 included) answers the same.
    retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 2,
    queryFn: async ({ signal }) => {
      try {
        return await withReq({ signal, priority: 'background' }, () => getDomainClaim(id!));
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }
    },
    refetchInterval: (q) =>
      q.state.data?.status === 'verified' || q.state.data?.status === 'pending' ? 30_000 : false,
  });
}

export function useClaimDomain() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'domain_claim_started', props: (v: { region?: string }) => ({ region: v.region ?? null }) },
    mutationFn: claimDomain,
    onSuccess: (c) => {
      qc.setQueryData(['domain-claim', c.domain_id], c);
      qc.invalidateQueries({ queryKey: ['domains'] });
    },
  });
}

export function useVerifyClaim() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'domain_claim_verify_requested' },
    mutationFn: (domainId: string) => verifyDomainClaim(domainId),
    onSuccess: (c, domainId) => {
      qc.setQueryData(['domain-claim', domainId], c);
      // The checks run in the background; look again shortly.
      setTimeout(() => qc.invalidateQueries({ queryKey: ['domain-claim', domainId] }), 5_000);
    },
  });
}

// The claim TXT record drawn like any other DNS record.
export function claimRecord(c: DomainClaim): DnsRecord {
  const status: RecordStatus = c.status === 'pending' ? 'not_started' : 'verified';
  return { record: 'Claim', ...c.record, status };
}

// ---- Resend Forge

// The Forge record is the SPF record of type CNAME (it points at send.forge.rmta.net); its status is the
// domain's Forge status. Receive-only domains get only a new MX value, so they show no Forge record.
export const forgeRecord = (d: DomainDetail) => d.records.find((r) => r.record === 'SPF' && r.type === 'CNAME');

export function useEnableForge() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'domain_forge_enabled', props: (v: { returnPath?: string }) => ({ custom: !!v.returnPath }) },
    mutationFn: ({ id, returnPath }: { id: string; returnPath?: string }) => enableForge(id, returnPath),
    onSuccess: (d) => {
      qc.setQueryData(['domain', d.id], d);
      qc.invalidateQueries({ queryKey: ['domains'] });
    },
  });
}

export function useVerifyForge() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'domain_forge_verify_requested' },
    mutationFn: (id: string) => verifyForge(id),
    onSuccess: (_r, id) => setTimeout(() => qc.invalidateQueries({ queryKey: ['domain', id] }), 5_000),
  });
}
