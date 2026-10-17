import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

import i18n from '@/i18n';

// re: Pro is a one-time purchase with a 7-day full trial from the first launch. Both dates live in the
// keychain, which survives reinstalls on iOS, so deleting the app does not restart the trial.
// The relay will become the source of truth once store receipts are validated there (App Store
// Server API / Play Developer API); until then the app trusts StoreKit's own verified transactions.

export const PRO_SKU = 'dev.oprimo.re.pro';
export const TRIAL_DAYS = 7;

const INSTALL = 'pro.installAt';
const OWNED = 'pro.owned';
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
const DAY = 86_400_000;

export type ProState =
  | { kind: 'loading' }
  | { kind: 'trial'; endsAt: number; daysLeft: number }
  | { kind: 'pro' }
  | { kind: 'free'; endedAt: number };

let installAt: number | null = null;
let owned = false;
let state: ProState = { kind: 'loading' };
const listeners = new Set<() => void>();

function compute(now = Date.now()): ProState {
  if (owned) return { kind: 'pro' };
  if (installAt == null) return { kind: 'loading' };
  const endsAt = installAt + TRIAL_DAYS * DAY;
  if (now < endsAt) return { kind: 'trial', endsAt, daysLeft: Math.max(1, Math.ceil((endsAt - now) / DAY)) };
  return { kind: 'free', endedAt: endsAt };
}

function publish() {
  state = compute();
  listeners.forEach((fn) => fn());
}

export async function initPro() {
  const saved = await SecureStore.getItemAsync(INSTALL, opts);
  installAt = saved ? Number(saved) : Date.now();
  if (!saved) await SecureStore.setItemAsync(INSTALL, String(installAt), opts);
  owned = (await SecureStore.getItemAsync(OWNED, opts)) === '1';
  publish();
}

export async function setOwned(v: boolean) {
  owned = v;
  if (v) await SecureStore.setItemAsync(OWNED, '1', opts);
  else await SecureStore.deleteItemAsync(OWNED, opts);
  publish();
}

// Development only: move the trial start to test the trial, last-day and free states.
export async function devSetTrialStart(daysAgo: number) {
  installAt = Date.now() - daysAgo * DAY;
  await SecureStore.setItemAsync(INSTALL, String(installAt), opts);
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

// Store price when the store answered, else the launch price for the language (the Brazilian price is
// set by hand in the stores so it does not drift with the exchange rate).
export function fallbackPrice() {
  return i18n.language.startsWith('pt') ? { now: 'R$ 39,90', was: 'R$ 49,90' } : { now: 'US$ 9.99', was: 'US$ 14.99' };
}
