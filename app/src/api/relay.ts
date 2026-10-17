import * as Application from 'expo-application';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { mockRelay } from '@/api/relay-mock';
import { RELAY_URL } from '@/lib/config';

// Client for the push relay. The device credential (id + key) is created on first registration and
// kept in the keychain; the relay stores only the key's hash. No Resend token is ever sent here.
// The install id is generated here once and outlives the credential ("apagar meus dados do relay"
// drops the credential, not the install id), so the trial cannot restart by erasing or reinstalling.

const KEY = 'relay.device';
const INSTALL = 'relay.installId';
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

export type AlertEvent =
  'email.bounced' | 'email.complained' | 'email.failed' | 'inbox.email.received' | 'domain.updated';

export type AlertPrefs = {
  events: Partial<Record<AlertEvent, boolean>>;
  bounceThreshold: number | null;
  // Seconds alerts wait to become one push (relay default 15); byKind: one push per kind, not a summary.
  grouping?: { window: number; byKind: boolean };
  // Modo plantão: every alert right away and loud (Time Sensitive / "oncall" channel), through do not
  // disturb, until `until` or turned off.
  onCall?: { enabled: boolean; until: string | null };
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
  // False when the device is neither Pro nor in the trial: the advanced rules stay stored but paused.
  rulesActive?: boolean;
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

// What the relay answers about re: Pro, per install (the trial clock is the earliest of the install's
// and its teams'; a purchase is linked to every install that restores it).
export type Entitlement = {
  status: 'pro' | 'trial' | 'free';
  pro: boolean;
  trial: { startedAt: string; endsAt: string; active: boolean };
  purchase: { platform: 'apple' | 'google'; productId: string; purchasedAt: string } | null;
  serverTime: string;
};
let cached: string | null | undefined;
let install: Promise<string> | null = null;

// iOS: a random id in the keychain, which survives reinstalls. Android: ANDROID_ID, which is per
// app-signing key and also survives reinstalls (the keychain equivalent does not), kept in the
// keystore-backed store like the rest. Also the purchase's appAccountToken / obfuscatedAccountId.
export function installId() {
  install ??= (async () => {
    const saved = await SecureStore.getItemAsync(INSTALL, opts);
    if (saved) return saved;
    const id = (Platform.OS === 'android' && Application.getAndroidId()) || Crypto.randomUUID();
    await SecureStore.setItemAsync(INSTALL, id, opts);
    return id;
  })();
  return install;
}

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
      throw new RelayError(e.status ?? 500, e.message);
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
  if (!res.ok) throw new RelayError(res.status, json?.error ?? `HTTP ${res.status}`);
  return json as T;
}

export async function registerDevice(body: { platform: 'ios' | 'android'; locale: string; pushToken: string | null }) {
  const r = await call<{ deviceId: string; deviceKey: string }>('/v1/devices', { method: 'POST', body, auth: false });
  cached = `${r.deviceId}.${r.deviceKey}`;
  await SecureStore.setItemAsync(KEY, cached, opts);
}

// Pro and the trial are answered per device, so the device registers on first launch, push or not.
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

// Registers this install (and the hashes of its teams) and answers its plan; starts the trial the first
// time anything of it is seen. Idempotent.
export const registerInstall = async (teamHashes: string[]) =>
  call<Entitlement>('/v1/entitlement/install', { method: 'POST', body: { installId: await installId(), teamHashes } });
export const purchaseApple = (signedTransaction: string) =>
  call<Entitlement>('/v1/purchases/apple', { method: 'POST', body: { signedTransaction } });
export const purchaseGoogle = (purchaseToken: string, productId: string) =>
  call<Entitlement>('/v1/purchases/google', { method: 'POST', body: { purchaseToken, productId } });
export const restorePurchases = (body: { apple: string[]; google: { purchaseToken: string; productId: string }[] }) =>
  call<Entitlement & { restored: number }>('/v1/purchases/restore', { method: 'POST', body });
