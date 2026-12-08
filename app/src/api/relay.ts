import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { mockRelay } from '@/api/relay-mock';
import { RELAY_URL } from '@/lib/config';

// Client for the push relay. The device credential (id + key) is created on first registration and
// kept in the keychain; the relay stores only the key's hash. No Resend token is ever sent here.

const KEY = 'relay.device';
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

export type AlertEvent =
  | 'email.bounced'
  | 'email.complained'
  | 'email.failed'
  | 'inbox.email.received'
  | 'domain.updated'
  | 'email.delivery_delayed'
  | 'email.suppressed'
  | 'domain.deleted'
  | 'inbox.thread.assigned';

export type AlertPrefs = {
  events: Partial<Record<AlertEvent, boolean>>;
  bounceThreshold: number | null;
  // Seconds alerts wait to become one push (relay default 15); byKind: one push per kind, not a summary.
  grouping?: { window: number; byKind: boolean };
  // Modo plantão: every alert right away and loud (Time Sensitive / "oncall" channel), through do not
  // disturb, until `until` or turned off.
  onCall?: { enabled: boolean; until: string | null };
  // Recipient domains whose bounces and complaints don't push until `until` (Bounces, "mute for 24 h").
  mutes?: { domain: string; until: string }[];
  dnd: {
    enabled: boolean;
    start: string;
    end: string;
    days: number[];
    tz: string;
    bypassThreshold: boolean;
    vips: string[];
  };
};

export type Subscription = {
  id: string;
  // SHA-256(team_id) in hex: see teamRef() in features/alerts.ts.
  teamRef: string;
  label: string | null;
  hookUrl: string;
  webhookId: string | null;
  connected: boolean;
  prefs: AlertPrefs;
  lastEventAt: string | null;
  // dropped: events past the relay's per-hook limit, acknowledged but not pushed (older relays omit it).
  today: { received: number; delivered: number; dropped?: number };
  events: string[];
};

// The message is the relay's error code (rate_limited, too_many_subscriptions, …). Limit errors also
// carry `retryAfter` (seconds, on 429) or `limit` (the quota, on 409).
export type RelayErrorDetail = { retryAfter?: number; limit?: number };

export class RelayError extends Error {
  constructor(
    public status: number,
    message: string,
    public detail: RelayErrorDetail = {},
  ) {
    super(message);
  }
}

let cached: string | null | undefined;

async function credential() {
  if (cached === undefined) cached = await SecureStore.getItemAsync(KEY, opts);
  return cached;
}

export async function hasDevice() {
  return !!(await credential());
}

async function call<T>(path: string, init: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const cred = init.auth === false ? null : await credential();
  if (RELAY_URL === 'mock')
    return mockRelay<T>(path, init.method ?? 'GET', init.body, cred).catch((e) => {
      throw new RelayError(e.status ?? 500, e.message, e.detail);
    });
  const res = await fetch(RELAY_URL + path, {
    method: init.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(cred ? { Authorization: `Bearer ${cred}` } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => null);
  // The relay no longer knows this device (its data was erased, or the keychain outlived it: on iOS it
  // survives a reinstall). Keeping the credential would fail every call forever; dropping it puts
  // alerts back to "off", and turning them on registers the device again. Only the credential this
  // call used goes: one registered meanwhile stays.
  if (res.status === 401 && cred && cached === cred) await dropCredential();
  if (!res.ok) {
    const retryAfter = Number(json?.retryAfter ?? res.headers.get('retry-after'));
    const limit = Number(json?.limit);
    throw new RelayError(res.status, json?.error ?? `HTTP ${res.status}`, {
      ...(retryAfter > 0 ? { retryAfter } : {}),
      ...(limit > 0 ? { limit } : {}),
    });
  }
  return json as T;
}

export async function registerDevice(body: { platform: 'ios' | 'android'; locale: string; pushToken: string | null }) {
  const r = await call<{ deviceId: string; deviceKey: string }>('/v1/devices', { method: 'POST', body, auth: false });
  cached = `${r.deviceId}.${r.deviceKey}`;
  await SecureStore.setItemAsync(KEY, cached, opts);
}

// Registers this device with the relay once; later calls reuse the same credential.
let registering: Promise<void> | null = null;
export async function ensureDevice(locale: string) {
  if (await credential()) return;
  registering ??= registerDevice({
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    locale,
    pushToken: null,
  }).finally(() => (registering = null));
  await registering;
}

export const updateDevice = (body: { locale?: string; pushToken?: string | null; pushDenied?: boolean }) =>
  call<{ ok: true }>('/v1/devices/me', { method: 'PATCH', body });

async function dropCredential() {
  cached = null;
  await SecureStore.deleteItemAsync(KEY, opts);
}

export async function forgetDevice() {
  await call<void>('/v1/devices/me', { method: 'DELETE' }).catch(() => {});
  await dropCredential();
}

export const sendTest = () => call<{ ok: true }>('/v1/devices/me/test', { method: 'POST' });
export const listSubscriptions = () => call<Subscription[]>('/v1/subscriptions');
export const reserveSubscription = (body: { teamRef: string; label: string | null; prefs?: AlertPrefs }) =>
  call<Subscription>('/v1/subscriptions', { method: 'POST', body });
export const connectWebhook = (id: string, body: { webhookId: string; signingSecret: string }) =>
  call<{ ok: true }>(`/v1/subscriptions/${encodeURIComponent(id)}/webhook`, { method: 'PUT', body });
export const updateSubscription = (id: string, body: { prefs?: AlertPrefs; label?: string | null }) =>
  call<Subscription>(`/v1/subscriptions/${encodeURIComponent(id)}`, { method: 'PATCH', body });
export const removeSubscription = (id: string) =>
  call<void>(`/v1/subscriptions/${encodeURIComponent(id)}`, { method: 'DELETE' });
