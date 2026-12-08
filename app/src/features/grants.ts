import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { withReq } from '@/api/client';
import { listOAuthGrants, revokeOAuthGrant, type OAuthGrant } from '@/api/resend';
import { activeTokenClaimValues } from '@/auth/tokens';
import { OAUTH_CLIENT_ID } from '@/lib/config';

// Connected apps: the OAuth grants on the active team, from Settings and "O que o re: acessa?".

// re:'s client ids: the CIMD URL in use now, and the hand-registered client from before it.
const RE_CLIENTS = [OAUTH_CLIENT_ID, 'https://tryre.dev/oauth/client.json', 'f5ef884d-c133-4adf-ad06-93f4731c33b7'];
export const isReGrant = (g: OAuthGrant) => RE_CLIENTS.includes(g.client_id);

// A client id is either a CIMD URL (its host is what Resend's consent screen shows) or a registered UUID.
export function clientHost(g: OAuthGrant): string | null {
  if (!/^https?:\/\//.test(g.client_id)) return null;
  try {
    return new URL(g.client_id).host;
  } catch {
    return null;
  }
}

export type Grants = { active: OAuthGrant[]; revoked: OAuthGrant[]; mine: string | null };

export function useGrants() {
  return useQuery({
    queryKey: ['oauth-grants'],
    staleTime: 60_000,
    queryFn: async ({ signal }): Promise<Grants> => {
      const { data } = await withReq({ signal }, () => listOAuthGrants());
      const byNewest = (a: OAuthGrant, b: OAuthGrant) => b.created_at.localeCompare(a.created_at);
      const active = data.filter((g) => !g.revoked_at).sort(byNewest);
      const revoked = data.filter((g) => !!g.revoked_at).sort((a, b) => b.revoked_at!.localeCompare(a.revoked_at!));
      // This device's grant: its id appears among the access token's claims, or it is the only active
      // grant of re: (this device is signed in, so one of them is its own).
      const claims = new Set(await activeTokenClaimValues());
      const ours = active.filter(isReGrant);
      const mine = ours.find((g) => claims.has(g.id))?.id ?? (ours.length === 1 ? ours[0].id : null);
      return { active, revoked, mine };
    },
  });
}

export function useRevokeGrant() {
  const qc = useQueryClient();
  return useMutation({
    meta: {
      event: 'oauth_grant_revoked',
      props: (v: { re: boolean; mine: boolean }) => ({ re: v.re, this_device: v.mine }),
    },
    mutationFn: ({ id }: { id: string; re: boolean; mine: boolean }) => revokeOAuthGrant(id),
    onSuccess: (r) =>
      qc.setQueryData<Grants>(['oauth-grants'], (d) => {
        const g = d?.active.find((x) => x.id === r.id);
        if (!d || !g) return d;
        const done = { ...g, revoked_at: r.revoked_at, revoked_reason: r.revoked_reason };
        return { ...d, active: d.active.filter((x) => x.id !== r.id), revoked: [done, ...d.revoked] };
      }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['oauth-grants'] }),
  });
}
