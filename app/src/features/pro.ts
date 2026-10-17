import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

import {
  ensureDevice,
  purchaseApple,
  purchaseGoogle,
  registerInstall,
  RelayError,
  restorePurchases,
  type Entitlement,
} from '@/api/relay';
import { listTeams } from '@/auth/tokens';
import i18n from '@/i18n';
import { prefs as kv } from '@/lib/storage';

// re: Pro is a one-time purchase with a 7-day full trial. The relay is the source of truth: it keeps the
// trial clock per install and per Resend team (the earliest wins, so reinstalling, erasing relay data or
// adding the same team on another phone does not restart it) and verifies purchases with the App Store /
// Play. Its last answer is cached here so the app works offline. A purchase the relay could not verify
// yet (store or relay down) stays "pending" in the keychain, unlocks Pro locally, and is sent again on
// the next refresh.

export const PRO_SKU = 'dev.oprimo.re.pro';
export const TRIAL_DAYS = 7;

const OWNED = 'pro.owned';
const PENDING = 'pro.pending';
const CACHE = 'pro.entitlement';
const FIRST_SEEN = 'pro.firstSeen';
const DEV_TRIAL = 'pro.devTrialStart';
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
const DAY = 86_400_000;
const REFRESH_EVERY = 15 * 60_000;

export type ProState =
  | { kind: 'loading' }
  | { kind: 'trial'; endsAt: number; daysLeft: number }
  | { kind: 'pro' }
  | { kind: 'free'; endedAt: number };

// What the relay said, with the clock offset so a wrong phone clock does not move the trial.
type Cached = { status: Entitlement['status']; trialEndsAt: number; offset: number; at: number };

// A purchase waiting for the relay: StoreKit's signed transaction, or Play's token and product.
export type Proof = { apple: string } | { google: { purchaseToken: string; productId: string } };

let ready = false;
let owned = false;
let lastRefresh = 0;
let state: ProState = { kind: 'loading' };
const listeners = new Set<() => void>();

function readCache(): Cached | null {
  try {
    const raw = kv.get(CACHE);
    return raw ? (JSON.parse(raw) as Cached) : null;
  } catch {
    return null;
  }
}

function writeCache(e: Entitlement) {
  const c: Cached = {
    status: e.status,
    trialEndsAt: Date.parse(e.trial.endsAt),
    offset: Date.parse(e.serverTime) - Date.now(),
    at: Date.now(),
  };
  kv.set(CACHE, JSON.stringify(c));
}

const trialOrFree = (endsAt: number, now: number): ProState =>
  now < endsAt
    ? { kind: 'trial', endsAt, daysLeft: Math.max(1, Math.ceil((endsAt - now) / DAY)) }
    : { kind: 'free', endedAt: endsAt };

function compute(isOwned: boolean): ProState {
  const dev = __DEV__ ? kv.get(DEV_TRIAL) : null;
  if (dev) return trialOrFree(Number(dev) + TRIAL_DAYS * DAY, Date.now());
  if (isOwned) return { kind: 'pro' };
  const c = readCache();
  if (c?.status === 'pro') return { kind: 'pro' };
  if (c) return trialOrFree(c.trialEndsAt, Date.now() + c.offset);
  // Never heard from the relay (first launch offline): a provisional trial from the first launch,
  // replaced by the relay's answer as soon as it comes.
  const first = Number(kv.get(FIRST_SEEN));
  return first ? trialOrFree(first + TRIAL_DAYS * DAY, Date.now()) : { kind: 'loading' };
}

function publish() {
  if (!ready) return;
  state = compute(owned);
  listeners.forEach((fn) => fn());
}

// Team ids go to the relay only as SHA-256 (of the trimmed, lowercased id), like the relay stores them.
async function teamHashes() {
  const { teams } = await listTeams();
  return Promise.all(
    teams.map((t) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, t.trim().toLowerCase())),
  );
}

export async function initPro() {
  if (!kv.get(FIRST_SEEN)) kv.set(FIRST_SEEN, String(Date.now()));
  owned = (await SecureStore.getItemAsync(OWNED, opts)) === '1';
  ready = true;
  publish();
}

async function setOwned(v: boolean) {
  owned = v;
  if (v) await SecureStore.setItemAsync(OWNED, '1', opts);
  else await SecureStore.deleteItemAsync(OWNED, opts);
  publish();
}

function apply(e: Entitlement) {
  writeCache(e);
  publish();
}

// Registers the install with its teams and takes the relay's answer (which starts the trial the first
// time). Throttled unless forced (sign-in, team added or switched); offline, the cached answer stays.
export async function refreshPro(force = false) {
  if (!force && Date.now() - lastRefresh < REFRESH_EVERY) return;
  const hashes = await teamHashes().catch(() => []);
  if (!hashes.length) return; // signed out: nothing to ask about yet
  lastRefresh = Date.now();
  try {
    await ensureDevice(i18n.language);
    const pending = await SecureStore.getItemAsync(PENDING, opts);
    const e = await registerInstall(hashes);
    apply(e);
    if (pending) await send(JSON.parse(pending) as Proof).catch(() => {});
    else if (e.status !== 'pro' && owned) await setOwned(false); // refunded, or never verified
  } catch {
    lastRefresh = 0; // try again on the next foreground
  }
}

export class PurchaseRejected extends Error {
  constructor(public code: string) {
    super(code);
  }
}

async function send(p: Proof) {
  const e =
    'apple' in p ? await purchaseApple(p.apple) : await purchaseGoogle(p.google.purchaseToken, p.google.productId);
  await SecureStore.deleteItemAsync(PENDING, opts);
  apply(e);
  await setOwned(e.status === 'pro');
  return e;
}

// A new store purchase goes to the relay for verification. Rejected (invalid, revoked, still pending
// payment) → no Pro. Store or relay unreachable → Pro now, verification later (StoreKit / Play already
// confirmed it on the device).
export async function applyPurchase(p: Proof) {
  try {
    await ensureDevice(i18n.language);
    await registerInstall(await teamHashes());
    await send(p);
  } catch (e) {
    if (e instanceof RelayError && e.status === 422) throw new PurchaseRejected(e.message);
    await SecureStore.setItemAsync(PENDING, JSON.stringify(p), opts);
    await setOwned(true);
  }
}

// "Restaurar compra": everything the store lists for this Apple ID / Google account, linked to this
// install by the relay. Relay unreachable → the newest one is kept pending, as for a purchase.
export async function applyRestore(proofs: Proof[]) {
  if (!proofs.length) return false;
  try {
    await ensureDevice(i18n.language);
    await registerInstall(await teamHashes());
    const e = await restorePurchases({
      apple: proofs.flatMap((p) => ('apple' in p ? [p.apple] : [])),
      google: proofs.flatMap((p) => ('google' in p ? [p.google] : [])),
    });
    await SecureStore.deleteItemAsync(PENDING, opts);
    apply(e);
    await setOwned(e.status === 'pro');
    return e.status === 'pro';
  } catch (e) {
    if (e instanceof RelayError && e.status < 500 && e.status !== 409) return false;
    await SecureStore.setItemAsync(PENDING, JSON.stringify(proofs.at(-1)), opts);
    await setOwned(true);
    return true;
  }
}

// Development only: move the trial start to test the trial, last-day and free states; null goes back
// to the relay's answer.
export function devSetTrialStart(daysAgo: number | null) {
  if (!__DEV__) return;
  kv.set(DEV_TRIAL, daysAgo == null ? '' : String(Date.now() - daysAgo * DAY));
  publish();
}

export function usePro() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => state,
  );
}

// Trial and Pro unlock everything; only "free" is gated. While loading, nothing is locked yet.
export const hasPro = (s: ProState) => s.kind !== 'free';

// For code outside React (notification actions, possibly in a background launch): the cached answer,
// without waiting for the relay.
export async function proNow() {
  const isOwned = owned || (await SecureStore.getItemAsync(OWNED, opts)) === '1';
  return hasPro(compute(isOwned));
}

// Store price when the store answered, else the launch price for the language (the Brazilian price is
// set by hand in the stores so it does not drift with the exchange rate).
export function fallbackPrice() {
  return i18n.language.startsWith('pt') ? { now: 'R$ 39,90', was: 'R$ 49,90' } : { now: 'US$ 9.99', was: 'US$ 14.99' };
}
