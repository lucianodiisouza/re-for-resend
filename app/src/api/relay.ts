import * as SecureStore from 'expo-secure-store';

import { RELAY_URL } from '@/lib/config';

// Client for the push relay. The device credential (id + key) is created on first registration and
// kept in the keychain; the relay stores only the key's hash. No Resend token is ever sent here.

const KEY = 'relay.device';
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

export type AlertEvent =
  'email.bounced' | 'email.complained' | 'email.failed' | 'inbox.email.received' | 'domain.updated';

export type AlertPrefs = {
  events: Partial<Record<AlertEvent, boolean>>;
  bounceThreshold: number | null;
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
  teamRef: string;
  label: string | null;
  hookUrl: string;
  webhookId: string | null;
  connected: boolean;
  prefs: AlertPrefs;
  lastEventAt: string | null;
  today: { received: number; delivered: number };
  events: string[];
};

export class RelayError extends Error {
  constructor(
    public status: number,
    message: string,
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
  if (!res.ok) throw new RelayError(res.status, json?.error ?? `HTTP ${res.status}`);
  return json as T;
}

export async function registerDevice(body: { platform: 'ios' | 'android'; locale: string; pushToken: string | null }) {
  const r = await call<{ deviceId: string; deviceKey: string }>('/v1/devices', { method: 'POST', body, auth: false });
  cached = `${r.deviceId}.${r.deviceKey}`;
  await SecureStore.setItemAsync(KEY, cached, opts);
}

export const updateDevice = (body: { locale?: string; pushToken?: string | null; pushDenied?: boolean }) =>
  call<{ ok: true }>('/v1/devices/me', { method: 'PATCH', body });

export async function forgetDevice() {
  await call<void>('/v1/devices/me', { method: 'DELETE' }).catch(() => {});
  cached = null;
  await SecureStore.deleteItemAsync(KEY, opts);
}

export const sendTest = () => call<{ ok: true }>('/v1/devices/me/test', { method: 'POST' });
export const listSubscriptions = () => call<Subscription[]>('/v1/subscriptions');
export const reserveSubscription = (body: { teamRef: string; label: string | null; prefs?: AlertPrefs }) =>
  call<Subscription>('/v1/subscriptions', { method: 'POST', body });
export const connectWebhook = (id: string, body: { webhookId: string; signingSecret: string }) =>
  call<{ ok: true }>(`/v1/subscriptions/${id}/webhook`, { method: 'PUT', body });
export const updateSubscription = (id: string, body: { prefs?: AlertPrefs; label?: string | null }) =>
  call<Subscription>(`/v1/subscriptions/${id}`, { method: 'PATCH', body });
export const removeSubscription = (id: string) => call<void>(`/v1/subscriptions/${id}`, { method: 'DELETE' });
