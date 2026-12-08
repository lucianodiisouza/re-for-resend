import Constants from 'expo-constants';
import { ExtensionStorage } from '@bacons/apple-targets';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { androidWidgetStorage } from '../../modules/re-android-widgets';
import type { Inbox, Thread } from '@/api/inboxes';
import type { Domain, MetricsResponse } from '@/api/resend';
import { useAuth } from '@/auth/auth';
import i18n, { useLang } from '@/i18n';
import { parseAddress, savedInbox, useInboxes, useThreads } from '@/features/inbox';
import { useAttention, useOverview } from '@/features/overview';
import { teamName } from '@/features/team';
import { parseApiDate } from '@/features/emails';
import { privacyStore } from '@/lib/privacy';
import { prefs } from '@/lib/storage';
import { useTheme } from '@/theme/theme';

// iOS widgets, the lock screen and Siri read a summary that the app writes into the App Group
// (targets/widget/_shared/ReSummary.swift has the same shape); Android widgets read the same JSON from
// SharedPreferences (modules/re-android-widgets, Summary.kt). Extensions never call the API or
// refresh OAuth: refreshing there could rotate the refresh token under the app and revoke the grant.
// Nothing here fetches either: the bridge watches the query cache and writes after the overview and
// inbox queries refresh. What it adds (the 24h overview, since the Visão geral opens on 7d, and the
// inbox's first page) uses the screens' own query keys and cache times.

// Same group as the entitlement in app.config.ts ("group." + bundle id), so forks need no edit here.
const GROUP: string =
  (Constants.expoConfig?.ios?.entitlements?.['com.apple.security.application-groups'] as string[] | undefined)?.[0] ??
  'group.dev.oprimo.re';
const KEY = 'summary';

type Storage = { get(): string | null; set(json: string): void; remove(): void };

const appGroup = Platform.OS === 'ios' ? new ExtensionStorage(GROUP) : null;
const storage: Storage | null = appGroup
  ? {
      get: () => appGroup.get(KEY),
      set: (json) => {
        appGroup.set(KEY, json);
        ExtensionStorage.reloadWidget();
      },
      remove: () => {
        appGroup.remove(KEY);
        ExtensionStorage.reloadWidget();
      },
    }
  : androidWidgetStorage;

type Overview = NonNullable<ReturnType<typeof useOverview>['data']>;

type Period = {
  sent: number;
  sentDelta: number | null;
  deliveryRate: number | null;
  openRate: number | null;
  bounceRate: number | null;
  bounced: number;
  bars: number[];
  bounceBars: number[];
};

type TeamSummary = {
  id: string;
  name: string;
  updatedAt: number;
  day?: Period;
  week?: Period;
  bouncesLastHour?: number;
  pendingDomains?: number;
  // Ids for deep links and the domain list are read by Android; iOS ignores keys it does not know.
  domains?: { id: string; name: string; status: string }[];
  inbox?: {
    id?: string;
    address: string;
    unread: number;
    threads: { id?: string; from: string; subject: string; at: number; unread: boolean }[];
  };
};

type Summary = {
  v: 1;
  updatedAt: number;
  lang: string;
  theme: string;
  activeTeam: string | null;
  teams: TeamSummary[];
};

function read(): Summary | null {
  try {
    const raw = storage?.get();
    return raw ? (JSON.parse(raw) as Summary) : null;
  } catch {
    return null;
  }
}

// Only keys the widgets show; undefined keeps the previous value, so a period the user has not
// opened this session still shows its last numbers. The cache holds the raw open rate: like the
// overview screen, no domain with open tracking means "—", not 0%.
function period(o: Overview | undefined, tracksOpens: boolean): Period | undefined {
  if (!o) return undefined;
  return {
    sent: o.sent,
    sentDelta: o.sentDelta,
    deliveryRate: o.deliveryRate,
    openRate: tracksOpens ? o.openRate : null,
    bounceRate: o.bounceRate,
    bounced: o.bounced,
    bars: o.bars,
    bounceBars: o.bounceBars,
  };
}

type Cache = ReturnType<typeof useQueryClient>;

// `from` is the thread's latest sender, which is the inbox itself after a reply. Like the inbox
// screen, the row names the other party: the first recipient then.
function otherParty(t: Thread, self: string) {
  const from = parseAddress(t.from);
  return (from.address.toLowerCase() === self && t.to[0] ? parseAddress(t.to[0]) : from).name;
}

function inboxSummary(qc: Cache): TeamSummary['inbox'] {
  const inboxes = qc.getQueryData<Inbox[]>(['inboxes']);
  if (!inboxes?.length) return undefined;
  const inbox = inboxes.find((i) => i.id === savedInbox()) ?? inboxes[0];
  const pages = qc.getQueryData<InfiniteData<{ data: Thread[] }>>(['threads', inbox.id, 'inbox']);
  // Latest threads, unread first: an inbox with nothing unread still shows its last messages.
  const threads = [...(pages?.pages[0]?.data ?? [])].sort((a, b) => Number(a.read) - Number(b.read)).slice(0, 5);
  const self = inbox.email_address.toLowerCase();
  // The widget sits on the home and lock screens, outside the app lock: with Face ID on open or privacy mode
  // on, senders and subjects stay in the app and the widget shows only the unread count.
  const hide = prefs.get('lock.open') === '1' || privacyStore.get();
  return {
    id: inbox.id,
    address: inbox.email_address,
    unread: inbox.unread,
    threads: (hide ? [] : threads).map((t) => ({
      id: t.id,
      from: otherParty(t, self),
      subject: t.subject ?? '',
      at: parseApiDate(t.received_at),
      unread: !t.read,
    })),
  };
}

function write(qc: Cache, team: string, teams: string[]) {
  if (!storage) return;
  const prev = read();
  const old = prev?.teams.find((t) => t.id === team);
  const domains = qc.getQueryData<Domain[]>(['domains']);
  const bounces = qc.getQueryData<MetricsResponse>(['bounces-1h']);
  const tracksOpens = domains?.some((d) => d.open_tracking) ?? true;
  const next: TeamSummary = {
    ...old,
    id: team,
    name: teamName(team),
    updatedAt: Date.now(),
    day: period(qc.getQueryData<Overview>(['overview', '24h']), tracksOpens) ?? old?.day,
    week: period(qc.getQueryData<Overview>(['overview', '7d']), tracksOpens) ?? old?.week,
    bouncesLastHour: bounces ? (bounces.totals.bounced ?? 0) : old?.bouncesLastHour,
    pendingDomains: domains ? domains.filter((d) => d.status !== 'verified').length : old?.pendingDomains,
    domains: domains
      ? domains.filter((d) => d.status !== 'verified').map((d) => ({ id: d.id, name: d.name, status: d.status }))
      : old?.domains,
    inbox: inboxSummary(qc) ?? old?.inbox,
  };
  const summary: Summary = {
    v: 1,
    updatedAt: Date.now(),
    lang: i18n.language,
    theme: prefs.get('theme') ?? 'dark',
    activeTeam: team,
    // Teams signed out on this device drop out of the widget's team picker.
    teams: [next, ...(prev?.teams ?? []).filter((t) => t.id !== team && teams.includes(t.id))],
  };
  storage.set(JSON.stringify(summary));
}

const WATCHED = new Set(['overview', 'bounces-1h', 'domains', 'inboxes', 'threads']);

// Mounted once while signed in. Writes on start and after each successful refresh of a watched query,
// debounced so a pull-to-refresh that settles several queries writes once.
export function WidgetBridge() {
  const qc = useQueryClient();
  const { team, teams } = useAuth();
  // Language and theme changes rewrite the summary so the widgets follow them.
  const lang = useLang();
  const { pref } = useTheme();

  useEffect(() => {
    if (!storage || !team) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => write(qc, team, teams), 800);
    };
    schedule();
    const unsubscribe = qc.getQueryCache().subscribe((e) => {
      if (e.type !== 'updated' || e.action.type !== 'success') return;
      if (WATCHED.has(String(e.query.queryKey[0]))) schedule();
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [qc, team, teams, lang, pref]);

  // The feed starts a few seconds in, after the screen on display has asked for what it needs: its
  // requests are for the widgets, which nobody is looking at while the app is open.
  const [feed, setFeed] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setFeed(true), FEED_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  return storage && feed ? <WidgetFeed /> : null;
}

const FEED_DELAY_MS = 4000;

// Keeps the queries the widgets lead with (24h metrics, bounces in the last hour, the inbox's first
// page) in the cache even when the user never opens that period or tab. Same keys as the screens.
function WidgetFeed() {
  useOverview('24h');
  useAttention();
  const inboxes = useInboxes();
  const inbox = inboxes.data?.find((i) => i.id === savedInbox()) ?? inboxes.data?.[0];
  useThreads(inbox?.id, 'inbox');
  return null;
}

// Signing out of the last team clears the widgets back to "open re:".
export function clearWidgetSummary() {
  if (!storage) return;
  storage.remove();
}
