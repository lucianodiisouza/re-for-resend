import { ExtensionStorage } from '@bacons/apple-targets';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import type { Inbox, Thread } from '@/api/inboxes';
import type { Domain, MetricsResponse } from '@/api/resend';
import { useAuth } from '@/auth/auth';
import i18n, { useLang } from '@/i18n';
import { parseAddress, savedInbox } from '@/features/inbox';
import type { useOverview } from '@/features/overview';
import { hasPro, usePro } from '@/features/pro';
import { teamName } from '@/features/team';
import { parseApiDate } from '@/features/emails';
import { prefs } from '@/lib/storage';
import { useTheme } from '@/theme/theme';

// iOS widgets, the lock screen and Siri read a summary that the app writes into the App Group
// (targets/widget/_shared/ReSummary.swift has the same shape). Extensions never call the API or
// refresh OAuth: refreshing there could rotate the refresh token under the app and revoke the grant.
// Nothing here fetches either: the bridge watches the query cache and writes after the overview and
// inbox queries refresh, so widgets cost no extra requests against the team's rate limit.

const GROUP = 'group.dev.oprimo.re';
const KEY = 'summary';
const storage = Platform.OS === 'ios' ? new ExtensionStorage(GROUP) : null;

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
  inbox?: { address: string; unread: number; threads: { from: string; subject: string; at: number }[] };
};

type Summary = {
  v: 1;
  updatedAt: number;
  lang: string;
  theme: string;
  pro: boolean;
  activeTeam: string | null;
  teams: TeamSummary[];
};

function read(): Summary | null {
  try {
    const raw = storage?.get(KEY);
    return raw ? (JSON.parse(raw) as Summary) : null;
  } catch {
    return null;
  }
}

// Only keys the widgets show; undefined keeps the previous value, so a period the user has not
// opened this session still shows its last numbers.
function period(o: Overview | undefined): Period | undefined {
  if (!o) return undefined;
  return {
    sent: o.sent,
    sentDelta: o.sentDelta,
    deliveryRate: o.deliveryRate,
    openRate: o.openRate,
    bounceRate: o.bounceRate,
    bounced: o.bounced,
    bars: o.bars,
    bounceBars: o.bounceBars,
  };
}

type Cache = ReturnType<typeof useQueryClient>;

function inboxSummary(qc: Cache): TeamSummary['inbox'] {
  const inboxes = qc.getQueryData<Inbox[]>(['inboxes']);
  if (!inboxes?.length) return undefined;
  const inbox = inboxes.find((i) => i.id === savedInbox()) ?? inboxes[0];
  const pages = qc.getQueryData<InfiniteData<{ data: Thread[] }>>(['threads', inbox.id, 'inbox']);
  const unread = (pages?.pages[0]?.data ?? []).filter((t) => !t.read).slice(0, 3);
  return {
    address: inbox.email_address,
    unread: inbox.unread,
    threads: unread.map((t) => ({
      from: parseAddress(t.from).name,
      subject: t.subject ?? '',
      at: parseApiDate(t.received_at),
    })),
  };
}

function write(qc: Cache, team: string, teams: string[], pro: boolean) {
  if (!storage) return;
  const prev = read();
  const old = prev?.teams.find((t) => t.id === team);
  const domains = qc.getQueryData<Domain[]>(['domains']);
  const bounces = qc.getQueryData<MetricsResponse>(['bounces-1h']);
  const next: TeamSummary = {
    ...old,
    id: team,
    name: teamName(team),
    updatedAt: Date.now(),
    day: period(qc.getQueryData<Overview>(['overview', '24h'])) ?? old?.day,
    week: period(qc.getQueryData<Overview>(['overview', '7d'])) ?? old?.week,
    bouncesLastHour: bounces ? (bounces.totals.bounced ?? 0) : old?.bouncesLastHour,
    pendingDomains: domains ? domains.filter((d) => d.status !== 'verified').length : old?.pendingDomains,
    inbox: inboxSummary(qc) ?? old?.inbox,
  };
  const summary: Summary = {
    v: 1,
    updatedAt: Date.now(),
    lang: i18n.language,
    theme: prefs.get('theme') ?? 'dark',
    pro,
    activeTeam: team,
    // Teams signed out on this device drop out of the widget's team picker.
    teams: [next, ...(prev?.teams ?? []).filter((t) => t.id !== team && teams.includes(t.id))],
  };
  storage.set(KEY, JSON.stringify(summary));
  ExtensionStorage.reloadWidget();
}

const WATCHED = new Set(['overview', 'bounces-1h', 'domains', 'inboxes', 'threads']);

// Mounted once while signed in. Writes on start and after each successful refresh of a watched query,
// debounced so a pull-to-refresh that settles several queries writes once.
export function WidgetBridge() {
  const qc = useQueryClient();
  const { team, teams } = useAuth();
  const pro = hasPro(usePro());
  // Language and theme changes rewrite the summary so the widgets follow them.
  const lang = useLang();
  const { pref } = useTheme();

  useEffect(() => {
    if (!storage || !team) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => write(qc, team, teams, pro), 800);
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
  }, [qc, team, teams, pro, lang, pref]);

  return null;
}

// Signing out of the last team clears the widgets back to "open re:".
export function clearWidgetSummary() {
  if (!storage) return;
  storage.remove(KEY);
  ExtensionStorage.reloadWidget();
}
