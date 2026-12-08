import { useEffect, useMemo, useSyncExternalStore } from 'react';

import type { DomainStatus, Usage } from '@/api/resend';
import { useAuth } from '@/auth/auth';
import { bareAddress, domainOf } from '@/features/bounces';
import { parseApiDate, useEmails } from '@/features/emails';
import { noAccess, parseAddress, savedInbox, useInboxes, useThreads } from '@/features/inbox';
import { useDomains } from '@/features/overview';
import { useUsage } from '@/features/usage';
import { prefs } from '@/lib/storage';

// Atividade (lt-Activity): what happened in the account over the last 7 days, built from queries the
// app already caches (List Emails, Domains, the selected inbox's threads, GET /usage), so it works
// without push and adds no polling. Read state and the time a domain change or a limit was first
// noticed live in prefs, per team.

const WEEK = 7 * 86_400_000;
const MAX_READ = 500;

export type ActivityKind =
  | 'bounced'
  | 'complained'
  | 'failed'
  | 'suppressed'
  | 'received'
  | 'domainVerified'
  | 'domainPending'
  | 'domainFailed'
  | 'domainPartial'
  | 'usage';

export type UsageKey = 'contacts' | 'domains' | 'segments' | 'emailsMonthly' | 'emailsDaily';

export type ActivityItem = {
  id: string;
  kind: ActivityKind;
  at: number;
  // Address, display name or domain: blurred in privacy mode.
  who: string;
  // Subject line; for received mail the inbox address first.
  sub?: string;
  inbox?: string;
  usage?: { key: UsageKey; used: number; limit: number };
  // Grouped bounces or complaints: how many, and the read ids of the emails inside. Read state stays
  // per email, so a group that gains a new bounce shows as unread again and nothing else changes.
  count?: number;
  members?: string[];
  href:
    | { pathname: '/email/[id]'; params: { id: string } }
    | { pathname: '/bounces'; params: { ids: string } }
    | { pathname: '/domain/[id]'; params: { id: string } }
    | { pathname: '/thread/[id]'; params: { id: string; inbox: string } }
    | { pathname: '/usage' };
  unread: boolean;
};

// ---- local state: read ids, first-seen times, last domain status ----

type Local = { read: string[]; seen: Record<string, number>; domains: Record<string, DomainStatus> };

const key = (team: string) => `activity.${team}`;
const cache = new Map<string, Local>();
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

function load(team: string): Local {
  const hit = cache.get(team);
  if (hit) return hit;
  let v: Local = { read: [], seen: {}, domains: {} };
  try {
    const raw = prefs.get(key(team));
    if (raw) v = { ...v, ...(JSON.parse(raw) as Partial<Local>) };
  } catch {
    // a broken entry only costs the read marks
  }
  cache.set(team, v);
  return v;
}

function save(team: string, v: Local) {
  cache.set(team, v);
  prefs.set(key(team), JSON.stringify(v));
  listeners.forEach((fn) => fn());
}

export function markRead(team: string, ids: string[]) {
  if (!ids.length) return;
  const v = load(team);
  const read = [...new Set([...ids, ...v.read])].slice(0, MAX_READ);
  save(team, { ...v, read });
}

const DOMAIN_KIND: Record<DomainStatus, ActivityKind> = {
  verified: 'domainVerified',
  not_started: 'domainPending',
  pending: 'domainPending',
  failed: 'domainFailed',
  temporary_failure: 'domainFailed',
  partially_failed: 'domainFailed',
  partially_verified: 'domainPartial',
};

const EMAIL_KINDS = new Set(['bounced', 'complained', 'failed', 'suppressed']);
const HOUR = 3_600_000;

type Base = Omit<ActivityItem, 'unread'>;

// Bounces (and, separately, complaints) to the same recipient domain within an hour of the newest one
// become one item that opens Bounces agrupados. `items` is newest first; single ones stay as they are.
function groupBounces(items: Base[]): Base[] {
  // Each entry is a lone item or a cluster, kept where its newest item sits.
  const slots: Base[][] = [];
  const open = new Map<string, Base[]>();
  for (const i of items) {
    const domain = (i.kind === 'bounced' || i.kind === 'complained') && domainOf(bareAddress(i.who));
    const k = domain ? `${i.kind}:${domain}` : '';
    const g = k ? open.get(k) : undefined;
    if (g && g[0].at - i.at <= HOUR) g.push(i);
    else {
      const slot = [i];
      slots.push(slot);
      if (k) open.set(k, slot);
    }
  }
  return slots.map((g) => {
    if (g.length === 1) return g[0];
    const ids = g.map((x) => (x.href as { params: { id: string } }).params.id);
    return {
      ...g[0],
      id: `group:${g.at(-1)!.id}`,
      who: `@${domainOf(bareAddress(g[0].who))}`,
      sub: [...new Set(g.map((x) => bareAddress(x.who)))].join(', '),
      count: g.length,
      members: g.map((x) => x.id),
      href: { pathname: '/bounces', params: { ids: ids.join(',') } },
    };
  });
}

function usageQuotas(u: Usage): { key: UsageKey; used: number; limit: number | null }[] {
  return [
    { key: 'emailsMonthly', ...u.emails.monthly },
    { key: 'emailsDaily', ...u.emails.daily },
    { key: 'contacts', ...u.contacts },
    { key: 'segments', ...u.segments },
    { key: 'domains', ...u.domains },
  ];
}

// List Emails has no filter, so the feed reads the pages the app already has. `deep` (the Activity
// screen) loads older pages one at a time until the week is covered, up to MAX_PAGES requests.
const MAX_PAGES = 5;

export function useActivity({ deep = false }: { deep?: boolean } = {}) {
  const { team } = useAuth();
  const t = team ?? 'none';
  // The snapshot is the cached object itself: a new one after every save, so React (and the compiler's
  // memoization) see the change.
  const local = useSyncExternalStore(subscribe, () => load(t));

  const emails = useEmails();
  const domains = useDomains();
  const usage = useUsage();
  const inboxes = useInboxes();
  const inboxList = inboxes.data ?? [];
  const inbox = inboxList.find((i) => i.id === savedInbox()) ?? inboxList[0];
  const threads = useThreads(inbox?.id, 'inbox');

  // Domain and limit items have no event time in the API: they carry when the app first noticed them.
  // Computed in render, written to prefs in the effect below.
  const pages = emails.data?.pages;
  const oldest = pages?.at(-1)?.data.at(-1)?.created_at;
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = emails;
  useEffect(() => {
    if (!deep || !pages || !oldest || !hasNextPage || isFetchingNextPage || pages.length >= MAX_PAGES) return;
    if (parseApiDate(oldest) > Math.max(emails.dataUpdatedAt, 1) - WEEK) void fetchNextPage();
  }, [deep, pages, oldest, hasNextPage, isFetchingNextPage, fetchNextPage, emails.dataUpdatedAt]);

  // "Now" is when the newest of those answers arrived: pure in render, and it moves with every refetch.
  const now = Math.max(emails.dataUpdatedAt, domains.dataUpdatedAt, usage.dataUpdatedAt, threads.dataUpdatedAt);
  const derived = useMemo(() => {
    const since = now - WEEK;
    const seen: Record<string, number> = {};
    const readHere = new Set<string>();
    const out: Base[] = [];
    const firstSeen = (id: string, fallback: number) => local.seen[id] ?? (seen[id] = fallback);

    for (const p of emails.data?.pages ?? []) {
      for (const e of p.data) {
        if (!EMAIL_KINDS.has(e.last_event)) continue;
        const at = parseApiDate(e.created_at);
        if (at < since) continue;
        out.push({
          id: `email:${e.id}:${e.last_event}`,
          kind: e.last_event as ActivityKind,
          at,
          who: e.to[0] ?? '',
          sub: e.subject,
          href: { pathname: '/email/[id]', params: { id: e.id } },
        });
      }
    }

    for (const d of domains.data ?? []) {
      const before = local.domains[d.id];
      const changed = before != null && before !== d.status;
      const id = `domain:${d.id}:${d.status}`;
      // A verified domain only shows after a change to verified (for a week); the rest while unresolved.
      if (d.status === 'verified' && !changed && local.seen[id] == null) continue;
      const created = parseApiDate(d.created_at);
      const at = firstSeen(id, changed || created < since ? now : created);
      if (d.status === 'verified' && at < since) continue;
      out.push({
        id,
        kind: DOMAIN_KIND[d.status] ?? 'domainPending',
        at,
        who: d.name,
        href: { pathname: '/domain/[id]', params: { id: d.id } },
      });
    }

    if (inbox) {
      for (const p of threads.data?.pages ?? []) {
        for (const th of p.data) {
          const at = parseApiDate(th.received_at);
          if (at < since) continue;
          const id = `thread:${th.id}:${th.received_at}`;
          out.push({
            id,
            kind: 'received',
            at,
            who: parseAddress(th.from).name,
            sub: th.subject ?? '',
            inbox: inbox.email_address,
            href: { pathname: '/thread/[id]', params: { id: th.id, inbox: inbox.id } },
          });
          // Already read in the inbox: read here too.
          if (th.read) readHere.add(id);
        }
      }
    }

    if (usage.data) {
      for (const q of usageQuotas(usage.data)) {
        if (!q.limit) continue;
        const share = q.used / q.limit;
        if (share < 0.8) continue;
        const level = share >= 1 ? 100 : share >= 0.9 ? 90 : 80;
        const id = `usage:${q.key}:${level}`;
        out.push({
          id,
          kind: 'usage',
          at: firstSeen(id, now),
          who: '',
          usage: { key: q.key, used: q.used, limit: q.limit },
          href: { pathname: '/usage' },
        });
      }
    }

    out.sort((a, b) => b.at - a.at);
    return { out: groupBounces(out), seen, readHere };
  }, [emails.data, domains.data, threads.data, usage.data, inbox, local, now]);

  // Persist first-seen times and the domain statuses for the next change check.
  useEffect(() => {
    if (!domains.data && !Object.keys(derived.seen).length) return;
    const statuses = domains.data
      ? Object.fromEntries(domains.data.map((d) => [d.id, d.status]))
      : local.domains;
    const newSeen = Object.entries(derived.seen);
    const sameDomains =
      Object.keys(statuses).length === Object.keys(local.domains).length &&
      Object.entries(statuses).every(([k, s]) => local.domains[k] === s);
    if (!newSeen.length && sameDomains) return;
    const keep = new Set(derived.out.map((i) => i.id));
    const seen = Object.fromEntries(
      [...Object.entries(local.seen), ...newSeen].filter(([k]) => keep.has(k)),
    );
    save(t, { ...local, seen, domains: statuses });
  }, [derived, domains.data, local, t]);

  const read = useMemo(() => new Set(local.read), [local.read]);
  const items: ActivityItem[] = derived.out.map((i) => ({
    ...i,
    unread: (i.members ?? [i.id]).some((id) => !read.has(id) && !derived.readHere.has(id)),
  }));
  const unread = items.filter((i) => i.unread).length;

  // The inbox is optional (beta): without access it simply adds nothing.
  const inboxPending = !inboxes.error && (inboxes.isPending || (!!inbox && threads.isPending));
  // How far back the email items reach. List Emails has no date filter, so a busy week can be longer
  // than the pages read: then the list says "from the latest N emails" and the totals come from metrics.
  const loaded = (pages ?? []).flatMap((p) => p.data);
  const covered = !hasNextPage || (!!oldest && parseApiDate(oldest) <= Math.max(emails.dataUpdatedAt, 1) - WEEK);
  const scanned = { emails: loaded.length, covered: !pages || covered };

  const pending = !items.length && (emails.isPending || domains.isPending || usage.isPending || inboxPending);
  const failed = !items.length && !!emails.error && !!domains.error && !!usage.error;

  return {
    items,
    unread,
    pending,
    failed,
    scanned,
    markRead: (items: ActivityItem[]) => markRead(t, items.flatMap((i) => i.members ?? [i.id])),
    markAllRead: () => markRead(t, items.filter((i) => i.unread).flatMap((i) => i.members ?? [i.id])),
    refetch: () =>
      Promise.all([
        emails.refetch(),
        domains.refetch(),
        usage.refetch(),
        inboxes.error && noAccess(inboxes.error) ? null : inboxes.refetch(),
        inbox ? threads.refetch() : null,
      ]),
  };
}
