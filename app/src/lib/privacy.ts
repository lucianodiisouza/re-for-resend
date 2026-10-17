import { useSyncExternalStore } from 'react';

import { prefs } from '@/lib/storage';

// Privacy mode: hides what identifies people and the account (addresses, names, subjects, message text,
// domains, team names, ids) so a screen can be shown or screenshotted. Numbers stay readable. Text marks
// what is sensitive with `sensitive`; any text with an email address in it is hidden on its own.

const KEY = 'privacy.blur';
const listeners = new Set<() => void>();
let on = prefs.get(KEY) === '1';

export const privacyStore = {
  get: () => on,
  subscribe: (fn: () => void) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

export function setPrivacy(next: boolean) {
  on = next;
  prefs.set(KEY, next ? '1' : '0');
  listeners.forEach((fn) => fn());
}

export const usePrivacy = () => useSyncExternalStore(privacyStore.subscribe, privacyStore.get);
