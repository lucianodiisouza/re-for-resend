import { useSyncExternalStore } from 'react';

import type { Chain } from '@/features/flow';

// The flow being edited, shared by the editor and the step sheet it opens on top. One at a time:
// opening the editor starts a fresh draft. Kept in memory only.
export type Draft = { id?: string; root: Chain; dropped: number };

let draft: Draft | null = null;
const listeners = new Set<() => void>();

export const getDraft = () => draft;

export function setDraft(next: Draft | null) {
  draft = next;
  listeners.forEach((l) => l());
}

export const setRoot = (root: Chain) => draft && setDraft({ ...draft, root });

export function useDraft() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => draft,
  );
}
