import * as LocalAuthentication from 'expo-local-authentication';
import { useSyncExternalStore } from 'react';

import i18n from '@/i18n';
import { track } from '@/lib/analytics';
import { prefs } from '@/lib/storage';

// Two opt-in switches from Ajustes: lock the app on open, and confirm destructive actions with
// Face ID / Touch ID / fingerprint. Both fall back to the device passcode when biometrics fail.

export type LockPref = 'lock.open' | 'lock.destructive';

const listeners = new Set<() => void>();
const read = (k: LockPref) => prefs.get(k) === '1';

export function setLockPref(k: LockPref, on: boolean) {
  track('biometric_changed', { pref: k === 'lock.open' ? 'open' : 'destructive', on });
  prefs.set(k, on ? '1' : '0');
  listeners.forEach((fn) => fn());
}

export function useLockPref(k: LockPref) {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => read(k),
  );
}

export async function canUseBiometrics() {
  return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
}

export async function authenticate(promptMessage: string) {
  const r = await LocalAuthentication.authenticateAsync({
    promptMessage,
    cancelLabel: i18n.t('form.cancel'),
  });
  return r.success;
}

// Runs before a destructive action. Passes through when the switch is off or the device has no biometrics.
export async function guard(promptMessage: string) {
  if (!read('lock.destructive')) return true;
  if (!(await canUseBiometrics())) return true;
  return authenticate(promptMessage);
}
