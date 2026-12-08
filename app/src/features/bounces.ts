import { withReq } from '@/api/client';
import { useQueries } from '@tanstack/react-query';

import { addSuppression, getEmail, type EmailSummary } from '@/api/resend';
import { useAction } from '@/features/actions';
import { parseApiDate, useEmails } from '@/features/emails';

// Bounces agrupados (lt-PushLanding): a handful of bounced or complained emails opened together, from
// a grouped push or a grouped item in Atividade. Rows come from List Emails pages the app already has;
// only the missing ones are fetched, at most MAX_FETCH, so a large push never turns into a burst of
// requests on the team's shared rate limit.

const MAX_FETCH = 5;

export type BounceRow = EmailSummary & { ms: number };

// The part after "@", lowercase; '' when the address has none.
export const domainOf = (address: string) => {
  const at = address.lastIndexOf('@');
  return at < 0
    ? ''
    : address
        .slice(at + 1)
        .replace(/>$/, '')
        .trim()
        .toLowerCase();
};

// "Ana <ana@x.com>" → "ana@x.com"
export const bareAddress = (address: string) => (address.match(/<([^>]+)>/)?.[1] ?? address).trim().toLowerCase();

export function useBounceGroup(ids: string[]) {
  const emails = useEmails();

  const listed = new Map<string, EmailSummary>();
  for (const p of emails.data?.pages ?? []) for (const e of p.data) if (ids.includes(e.id)) listed.set(e.id, e);
  // Wait for the first page before fetching: the ids are usually on it. A Retrieve already cached under
  // ['email', id] (the detail screen's key) is reused without a request while fresh.
  const missing = emails.isPending ? [] : ids.filter((id) => !listed.has(id)).slice(0, MAX_FETCH);
  const fetched = useQueries({
    queries: missing.map((id) => ({
      queryKey: ['email', id],
      staleTime: 60_000,
      queryFn: ({ signal }) => withReq({ signal }, () => getEmail(id)),
    })),
  });
  for (const q of fetched) if (q.data) listed.set(q.data.id, q.data);

  const rows: BounceRow[] = ids
    .map((id) => listed.get(id))
    .filter((e): e is EmailSummary => !!e)
    .map((e) => ({ ...e, ms: parseApiDate(e.created_at) }))
    .sort((a, b) => a.ms - b.ms);

  const addresses = [...new Set(rows.flatMap((e) => e.to.map(bareAddress)))];
  const domains = new Set(addresses.map(domainOf));
  const domain = domains.size === 1 ? [...domains][0] : '';
  const kind: 'bounced' | 'complained' =
    rows.length && rows.every((e) => e.last_event === 'complained') ? 'complained' : 'bounced';

  return {
    rows,
    addresses,
    domain,
    kind,
    pending: emails.isPending || fetched.some((q) => q.isPending),
    failed: !rows.length && (!!emails.error || fetched.some((q) => q.error)),
    // Ids left out because they were past MAX_FETCH or could not be fetched.
    unseen: ids.length - rows.length,
    refetch: () => Promise.all([emails.refetch(), ...fetched.map((q) => q.refetch())]),
  };
}

export type SuppressResult = { ok: number; failed: string[] };

// One address per request, in order: the API client spaces them under the team's rate limit and
// honours retry-after. A failure does not stop the rest; the screen reports what was left.
export const useSuppressMany = () =>
  useAction(
    {
      event: 'bounces_suppressed',
      props: (v: { addresses: string[] }) => ({ count: v.addresses.length }),
    },
    async ({ addresses, onStep }: { addresses: string[]; onStep?: (done: number) => void }) => {
      const r: SuppressResult = { ok: 0, failed: [] };
      for (const a of addresses) {
        try {
          await addSuppression(a);
          r.ok++;
        } catch {
          r.failed.push(a);
        }
        onStep?.(r.ok + r.failed.length);
      }
      if (!r.ok) throw new Error('suppress_failed');
      return r;
    },
    () => [['suppressions']],
  );
