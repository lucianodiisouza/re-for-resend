import { useEffect, useRef, useState } from 'react';

import { useAuth } from '@/auth/auth';
import { prefs } from '@/lib/storage';

// What is being typed in a compose form lives on the device until it is sent, saved as a Resend draft or
// discarded: closing the sheet, switching apps or the app being killed does not lose it. Per team, so a
// draft never reopens under another team's sender. Content stays here only (never analytics or relay).

type Stored<T> = { v: T; at: number };

const storageKey = (team: string, key: string) => `draft.${team}.${key}`;
const DEBOUNCE = 400;

function read<T>(k: string): Stored<T> | null {
  const raw = prefs.get(k);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Stored<T>;
  } catch {
    return null;
  }
}

// `initial` is the form's own starting value; a saved draft wins over it unless `fresh` (the form was
// opened for something specific, like replying to a contact). `restoredAt` is when the restored draft
// was last edited (null when nothing was restored). Empty values are not kept.
export function useLocalDraft<T>(key: string, initial: T, isEmpty: (v: T) => boolean, fresh = false) {
  const { team } = useAuth();
  const k = storageKey(team ?? 'none', key);
  const [first] = useState(() => (fresh ? null : read<T>(k)));
  const [value, setValue] = useState<T>(() => first?.v ?? initial);
  const [restoredAt, setRestoredAt] = useState(first && !isEmpty(first.v) ? first.at : null);
  const cleared = useRef(false);
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);

  useEffect(() => {
    if (cleared.current) return;
    const id = setTimeout(() => {
      if (isEmpty(value)) prefs.remove(k);
      else prefs.set(k, JSON.stringify({ v: value, at: Date.now() } satisfies Stored<T>));
    }, DEBOUNCE);
    return () => clearTimeout(id);
    // isEmpty is a pure helper; the key and value are what matter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k, value]);

  // A close right after typing still keeps the last keystrokes.
  useEffect(
    () => () => {
      if (cleared.current) return;
      if (isEmpty(latest.current)) prefs.remove(k);
      else prefs.set(k, JSON.stringify({ v: latest.current, at: Date.now() } satisfies Stored<T>));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k],
  );

  return {
    value,
    set: (next: T | ((prev: T) => T)) => {
      cleared.current = false;
      setValue(next);
    },
    restoredAt,
    // Sent, saved elsewhere or discarded: nothing stays on the device.
    clear: () => {
      cleared.current = true;
      prefs.remove(k);
      setRestoredAt(null);
    },
    // Back to the form's starting value, without the saved draft.
    reset: () => {
      prefs.remove(k);
      setValue(initial);
      setRestoredAt(null);
    },
  };
}
