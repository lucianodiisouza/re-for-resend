import { prefs } from '@/lib/storage';

// A team's name as stored on this device, without React or auth: auth.tsx reads it too (features/team.ts
// imports auth, so it cannot be imported from there).
export const aliasKey = (id: string) => `team.alias.${id}`;
export const labelKey = (id: string) => `team.label.${id}`;

export function teamName(id: string): string {
  return prefs.get(aliasKey(id)) || prefs.get(labelKey(id)) || `Time ${id.slice(0, 8)}`;
}
