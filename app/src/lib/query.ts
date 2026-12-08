import {
  dehydrate,
  focusManager,
  hydrate,
  MutationCache,
  QueryClient,
  type DehydratedState,
  type Query,
} from '@tanstack/react-query';
import Constants from 'expo-constants';
import { AppState } from 'react-native';

import { ApiError } from '@/api/client';
import { SessionExpiredError } from '@/auth/tokens';
import { track, type Props } from '@/lib/analytics';
import { prefs } from '@/lib/storage';

// Every request counts against the team's rate limit, which is shared with the user's production
// traffic. So:
// - Retry only what can succeed on a second try: no answer at all (offline, timeout) and 5xx. A 4xx
//   will fail the same way, a 429 is already retried by the client after retry-after, and a request
//   the app cancelled stays cancelled.
// - An infinite list refreshes only its first page (`pages: 1`), whatever asks for it: pull to refresh,
//   an invalidation after a mutation, coming back online or to the foreground. Refetching every page
//   the user scrolled through would cost one request per page. `pages` is the option
//   queryClient.fetchInfiniteQuery takes; the infinite behavior reads it from the query's options.
// - Nothing refetches on focus unless a query opts in (`refetchOnWindowFocus: true`): only the cheap
//   summaries and the main lists' first page, each once its own staleTime has passed.
const retry = (count: number, e: unknown) =>
  count < 1 &&
  !(e instanceof SessionExpiredError) &&
  (!(e instanceof ApiError) || (e.code !== 'aborted' && (e.status === 0 || e.status >= 500)));

// Every mutation names its analytics event in `meta`; success logs it, failure logs action_failed.
// A module of its own so notification actions, which can run without the React tree, share it.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry, refetchOnWindowFocus: false, ...({ pages: 1 } as object) },
  },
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

// "Focus" is the app being in the foreground. Queries that opt in refetch when the app comes back if
// their data is stale, and polling (refetchInterval) stops while the app is in the background.
focusManager.setEventListener((setFocused) => {
  const sub = AppState.addEventListener('change', (s) => setFocused(s === 'active'));
  return () => sub.remove();
});

// ---- Cache that survives launches and team switches ----
//
// The lists and summaries are saved per team in the local kv store, so opening the app or switching
// back to a team shows the last data at once and refreshes behind it. Only list first pages and
// summaries are kept: never email bodies, thread messages, drafts, request logs or attachment URLs
// (signed, short-lived). Saved data older than a day, or from another app version, is ignored.

const PERSISTED = new Set([
  'overview',
  'overview-domains',
  'bounces-1h',
  'domains',
  'usage',
  'emails',
  'received',
  'inboxes',
  'threads',
  'broadcasts',
  'templates',
  'automations',
  'contacts',
  'segments',
  'segment-counts',
  'topics',
  'suppressions',
  'api-keys',
  'webhooks',
  'labels',
]);
const MAX_AGE = 24 * 3_600_000;
const BUSTER = Constants.expoConfig?.version ?? '0';
const key = (team: string) => `rq.${team}`;

type Saved = { at: number; buster: string; state: DehydratedState };

// Lists that carry people and message content (addresses, names, subjects). With Face ID on open they stay in
// memory only, so the copy on disk can't be read around the lock.
const PERSONAL = new Set(['emails', 'received', 'threads', 'contacts']);

const shouldSave = (q: Query) =>
  q.state.status === 'success' &&
  PERSISTED.has(String(q.queryKey[0])) &&
  !(prefs.get('lock.open') === '1' && PERSONAL.has(String(q.queryKey[0])));

// Infinite lists are saved with their first page only, the same page a refresh brings back.
function firstPages(state: DehydratedState): DehydratedState {
  return {
    ...state,
    queries: state.queries.map((q) => {
      const data = q.state.data as { pages?: unknown[]; pageParams?: unknown[] } | undefined;
      if (!data?.pages || data.pages.length <= 1) return q;
      return {
        ...q,
        state: { ...q.state, data: { pages: data.pages.slice(0, 1), pageParams: data.pageParams?.slice(0, 1) ?? [] } },
      };
    }),
  };
}

// Synchronous on purpose: it runs between clearing one team's cache and the screens rendering again,
// so they never see an empty cache in between and fire requests for nothing.
export function restoreCache(team: string) {
  const raw = prefs.get(key(team));
  if (!raw) return;
  try {
    const saved = JSON.parse(raw) as Saved;
    if (saved.buster !== BUSTER || Date.now() - saved.at > MAX_AGE) {
      prefs.remove(key(team));
      return;
    }
    hydrate(queryClient, saved.state);
  } catch {
    prefs.remove(key(team));
  }
}

// Saves the active team's cache at most once a second while it changes. Returns the stop function,
// which saves one last time so a team switch keeps everything up to the switch.
export function persistCache(team: string) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const save = () => {
    timer = null;
    const state = firstPages(dehydrate(queryClient, { shouldDehydrateQuery: shouldSave }));
    prefs.set(key(team), JSON.stringify({ at: Date.now(), buster: BUSTER, state } satisfies Saved));
  };
  const unsubscribe = queryClient.getQueryCache().subscribe((e) => {
    if (e.type !== 'updated' || e.action.type !== 'success' || timer) return;
    timer = setTimeout(save, 1000);
  });
  return () => {
    unsubscribe();
    if (timer) {
      clearTimeout(timer);
      save();
    }
  };
}

// A team that leaves the device (signed out, grant expired) takes everything saved under its id with it:
// the query cache, local drafts, activity, its alias and label, the last sender used.
export function forgetCache(team: string) {
  prefs.removeWhere((k) => k === key(team) || k.endsWith(`.${team}`) || k.includes(`.${team}.`));
}
