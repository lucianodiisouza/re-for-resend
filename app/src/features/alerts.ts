import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import type { TFunction } from 'i18next';
import { useState } from 'react';

import {
  connectWebhook,
  ensureDevice,
  forgetDevice,
  hasDevice,
  listSubscriptions,
  RelayError,
  removeSubscription,
  reserveSubscription,
  sendTest,
  updateDevice,
  updateSubscription,
  type AlertPrefs,
  type Subscription,
} from '@/api/relay';
import { ApiError, withReq } from '@/api/client';
import { createWebhook, deleteWebhook, getWebhook, setWebhookEvents } from '@/api/resend';
import { listTeams, teamId } from '@/auth/tokens';
import { setupChannels } from '@/features/channels';
import i18n from '@/i18n';
import { track } from '@/lib/analytics';
import { prefs as kv } from '@/lib/storage';

// Alerts = push through the relay. The app does the parts that need the user's Resend token (creating
// and deleting the webhook) and hands the relay the hook's id and signing secret, the team's ref (a
// hash, below), a label and the alert prefs.

// The relay never sees a team id: it gets SHA-256(team_id) in hex, which it echoes back in every push
// so the app can tell which team a push is for. Older builds sent the raw id; the relay hashes those.
export async function teamRef(team: string) {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, team);
}

const isRef = (s: string) => /^[0-9a-f]{64}$/.test(s);

// The local team a ref from the relay (or a push) points at, or null if it isn't signed in here.
export async function teamForRef(ref: string): Promise<string | null> {
  const { teams } = await listTeams();
  if (!isRef(ref)) return teams.includes(ref) ? ref : null;
  for (const t of teams) if ((await teamRef(t)) === ref) return t;
  return null;
}

// Removes a team's webhook from Resend and its subscription from the relay, so a team that is signed
// out stops sending pushes. Needs the team's token, so it runs before the grant is revoked.
export async function teardownTeamAlerts(team: string) {
  if (!(await hasDevice())) return;
  const ref = await teamRef(team);
  const subs = await listSubscriptions().catch(() => [] as Subscription[]);
  for (const s of subs) {
    if (s.teamRef !== ref && s.teamRef !== team) continue;
    if (s.webhookId) await deleteWebhook(s.webhookId, team).catch(() => {});
    await removeSubscription(s.id).catch(() => {});
  }
}

export const ALERT_EVENTS = [
  'email.bounced',
  'email.complained',
  'email.failed',
  'inbox.email.received',
  'domain.updated',
  // Optional, off by default (relay/src/prefs.ts).
  'email.delivery_delayed',
  'email.suppressed',
  'domain.deleted',
  'inbox.thread.assigned',
] as const;

// What onboarding offers: the optional events above are left for Alertas.
export const CORE_ALERT_EVENTS = ALERT_EVENTS.slice(0, 5);

const projectId = (): string | undefined =>
  Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;

export const pushAvailable = () => !!projectId();

const DRAFT = 'alerts.draft';

// Choices made before alerts are on (onboarding) wait here and become the subscription's first prefs.
export function saveDraftPrefs(p: AlertPrefs) {
  kv.set(DRAFT, JSON.stringify(p));
}

export function defaultPrefs(): AlertPrefs {
  try {
    const draft = kv.get(DRAFT);
    if (draft) return JSON.parse(draft) as AlertPrefs;
  } catch {
    // a broken draft falls back to the defaults below
  }
  return {
    events: {
      'email.bounced': true,
      'email.complained': true,
      'email.failed': false,
      'inbox.email.received': true,
      'domain.updated': true,
    },
    bounceThreshold: 2,
    grouping: { window: 15, byKind: false },
    onCall: { enabled: false, until: null },
    dnd: {
      enabled: false,
      start: '23:00',
      end: '08:00',
      days: [0, 1, 2, 3, 4, 5, 6],
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      bypassThreshold: true,
      vips: [],
    },
  };
}

export type AlertsState =
  | { kind: 'off' }
  | { kind: 'denied'; sub: Subscription | null }
  | { kind: 'repair'; sub: Subscription }
  | { kind: 'on'; sub: Subscription };

export class AlertsError extends Error {
  constructor(public code: 'denied' | 'no_project' | 'no_team') {
    super(code);
  }
}

// What the relay's limits mean for the user (relay/README.md, "Limits"). null for anything else, so
// callers keep their own message.
const RELAY_LIMITS = ['rate_limited', 'too_many_subscriptions', 'too_many_devices_for_team', 'no_push_token'] as const;

export function relayErrorMessage(tr: TFunction, e: unknown): string | null {
  if (!(e instanceof RelayError)) return null;
  const code = RELAY_LIMITS.find((c) => c === e.message);
  if (!code) return null;
  if (code === 'rate_limited') {
    const s = e.detail.retryAfter;
    return s ? tr('alerts.relayError.rate_limited_in', { count: s }) : tr('alerts.relayError.rate_limited');
  }
  return tr(`alerts.relayError.${code}`, { limit: e.detail.limit ?? '—' });
}

// Message for a failed relay or alerts action: the limits above, the AlertsError codes, else the raw text.
export function alertsErrorMessage(tr: TFunction, e: Error): string {
  if (e instanceof AlertsError) return tr(`alerts.error.${e.code}`);
  return relayErrorMessage(tr, e) ?? e.message;
}

async function permission() {
  return (await Notifications.getPermissionsAsync()).status;
}

async function pushToken() {
  const id = projectId();
  if (!id) throw new AlertsError('no_project');
  await setupChannels();
  return (await Notifications.getExpoPushTokenAsync({ projectId: id })).data;
}

// The webhook can be deleted from the dashboard or by a teammate; the app finds out when it looks.
// A webhook made before the relay pushed more event kinds gets the missing ones added (any others the
// user subscribed it to stay), so a newly offered toggle works without reconnecting. One that still
// points at an old relay host (Railway, before the move to relay.tryre.dev) is pointed at the hook URL
// the relay hands out now, in the same call. A disabled one (switched off in the dashboard, or by
// Resend after failed deliveries) sends nothing, so it needs repair too, like a deleted one.
async function webhookGone(id: string, events: string[], hookUrl: string) {
  try {
    const wh = await getWebhook(id);
    if (wh.status === 'disabled') return true;
    const missing = events.filter((e) => !wh.events.includes(e));
    const moved = !!hookUrl && wh.endpoint !== hookUrl;
    if (missing.length || moved)
      await setWebhookEvents(id, {
        events: [...wh.events, ...missing],
        ...(moved ? { endpoint: hookUrl } : {}),
      }).catch(() => {});
    return false;
  } catch (e) {
    return e instanceof ApiError && e.status === 404;
  }
}

export function useAlerts() {
  return useQuery({
    queryKey: ['alerts'],
    staleTime: 30_000,
    queryFn: ({ signal }): Promise<AlertsState> =>
      withReq({ signal }, async () => {
        if (!(await hasDevice())) return { kind: 'off' };
        const team = await teamId();
        const ref = team ? await teamRef(team) : null;
        const subs = await listSubscriptions().catch((e) => {
          // A credential the relay no longer knows was just dropped (see relay.ts): alerts are off.
          if (e instanceof RelayError && e.status === 401) return null;
          throw e;
        });
        if (!subs) return { kind: 'off' };
        const sub = subs.find((s) => s.teamRef === ref) ?? null;
        if ((await permission()) === 'denied') return { kind: 'denied', sub };
        if (!sub) return { kind: 'off' };
        if (!sub.connected || !sub.webhookId || (await webhookGone(sub.webhookId, sub.events, sub.hookUrl)))
          return { kind: 'repair', sub };
        return { kind: 'on', sub };
      }),
  });
}

// Turning alerts on (or reconnecting): permission, push token, device, hook, Resend webhook, secret.
export function useEnableAlerts() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'alerts_enabled' },
    mutationFn: async ({ label, prefs }: { label: string | null; prefs?: AlertPrefs }) => {
      let status = await permission();
      if (status !== 'granted') {
        status = (await Notifications.requestPermissionsAsync()).status;
        track('push_permission', { granted: status === 'granted' });
      }
      if (status !== 'granted') throw new AlertsError('denied');
      const token = await pushToken();
      await ensureDevice(i18n.language);
      await updateDevice({ pushToken: token, locale: i18n.language });

      const team = await teamId();
      if (!team) throw new AlertsError('no_team');
      const sub = await reserveSubscription({ teamRef: await teamRef(team), label, prefs: prefs ?? defaultPrefs() });
      // Reconnecting replaces the old webhook rather than leaving a dead one behind.
      if (sub.webhookId) await deleteWebhook(sub.webhookId).catch(() => {});
      const wh = await createWebhook({ endpoint: sub.hookUrl, events: sub.events });
      await connectWebhook(sub.id, { webhookId: wh.id, signingSecret: wh.signing_secret });
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['alerts'] });
      qc.invalidateQueries({ queryKey: ['webhooks'] });
    },
  });
}

export function useUpdatePrefs() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'alerts_prefs_updated' },
    mutationFn: ({ id, prefs }: { id: string; prefs: AlertPrefs }) => updateSubscription(id, { prefs }),
    onMutate: async ({ prefs }) => {
      await qc.cancelQueries({ queryKey: ['alerts'] });
      const prev = qc.getQueryData<AlertsState>(['alerts']);
      qc.setQueryData<AlertsState>(['alerts'], (s) =>
        s && 'sub' in s && s.sub ? { ...s, sub: { ...s.sub, prefs } } : s,
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(['alerts'], ctx?.prev),
  });
}

export function useTestAlert() {
  return useMutation({ meta: { event: 'alerts_test_sent' }, mutationFn: sendTest });
}

// Turns alerts off for this team on this device: the Resend webhook goes, then the relay side.
export function useDisableAlerts() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'alerts_disabled' },
    mutationFn: async (sub: Subscription) => {
      if (sub.webhookId) await deleteWebhook(sub.webhookId).catch(() => {});
      await removeSubscription(sub.id);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['alerts'] });
      qc.invalidateQueries({ queryKey: ['webhooks'] });
    },
  });
}

// "Apagar meus dados do relay": removes this device's webhooks from every team signed in here, then
// everything on the relay.
export function useEraseRelayData() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'relay_data_erased' },
    mutationFn: async () => {
      if (await hasDevice()) {
        const subs = await listSubscriptions().catch(() => [] as Subscription[]);
        for (const s of subs) {
          const team = await teamForRef(s.teamRef);
          if (team && s.webhookId) await deleteWebhook(s.webhookId, team).catch(() => {});
        }
      }
      await forgetDevice();
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['alerts'] });
      qc.invalidateQueries({ queryKey: ['webhooks'] });
    },
  });
}

// Keeps the relay's copy of the push token and language current; called on start and language change.
export async function syncDevice() {
  if (!(await hasDevice())) return;
  const status = await permission();
  const patch: Parameters<typeof updateDevice>[0] = { locale: i18n.language, pushDenied: status === 'denied' };
  if (status === 'granted' && pushAvailable()) patch.pushToken = await pushToken().catch(() => undefined);
  await updateDevice(patch).catch(() => {});
}

const MUTE_MS = 24 * 3_600_000;

// "Silenciar esse domínio por 24 h" on Bounces: the relay skips bounce and complaint pushes for that
// recipient domain until then. Only while alerts are on for the team; `until` is when it ends, if muted.
export function useDomainMute(domain: string) {
  const alerts = useAlerts();
  const update = useUpdatePrefs();
  const sub = alerts.data?.kind === 'on' ? alerts.data.sub : null;
  // When the screen opened: enough to tell whether a mute is still on while it is shown.
  const [openedAt] = useState(() => Date.now());
  const live = (at: number) => (sub?.prefs.mutes ?? []).filter((m) => Date.parse(m.until) > at);
  const current = live(openedAt).find((m) => m.domain === domain);
  const save = (mutes: { domain: string; until: string }[]) =>
    sub ? update.mutateAsync({ id: sub.id, prefs: { ...sub.prefs, mutes } }) : Promise.reject(new Error('alerts_off'));
  return {
    available: !!sub && !!domain,
    until: current ? Date.parse(current.until) : null,
    pending: update.isPending,
    mute: () => {
      const now = Date.now();
      return save([
        ...live(now).filter((m) => m.domain !== domain),
        { domain, until: new Date(now + MUTE_MS).toISOString() },
      ]);
    },
    unmute: () => save(live(Date.now()).filter((m) => m.domain !== domain)),
  };
}
