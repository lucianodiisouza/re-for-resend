import { useEffect, useSyncExternalStore } from 'react';

import { useAuth } from '@/auth/auth';
import { useDomains } from '@/features/overview';
import { prefs } from '@/lib/storage';

import { aliasKey, labelKey, teamName } from './team-names';

// The API has no team endpoint and the access token only carries team_id. A team is shown by the
// name the user gave it here, else its main sending domain (first verified, else first), remembered
// so the switcher can label teams that are not active.

export { teamName };

let version = 0;
const listeners = new Set<() => void>();
const names = {
  get: () => version,
  subscribe: (fn: () => void) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

function bump() {
  version++;
  listeners.forEach((fn) => fn());
}

export function setAlias(id: string, alias: string) {
  prefs.set(aliasKey(id), alias.trim());
  bump();
}

export const hasAlias = (id: string) => !!prefs.get(aliasKey(id));

// Re-renders when any alias changes.
export function useTeamNames() {
  useSyncExternalStore(names.subscribe, names.get);
  return teamName;
}

export function useTeam() {
  const { team } = useAuth();
  const { data } = useDomains();
  useTeamNames();
  const main = data?.find((d) => d.status === 'verified') ?? data?.[0];

  // Remembers the domain label for the switcher; a write to storage, not to React state.
  useEffect(() => {
    if (team && main && prefs.get(labelKey(team)) !== main.name) {
      prefs.set(labelKey(team), main.name);
      bump();
    }
  }, [team, main]);

  const name = (team && prefs.get(aliasKey(team))) || main?.name || (team && prefs.get(labelKey(team))) || 'Resend';
  return { id: team, name, initial: name.charAt(0).toUpperCase() };
}
