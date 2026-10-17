import { useEffect } from 'react';

import { useAlerts, useUpdatePrefs } from '@/features/alerts';
import { hasPro, usePro } from '@/features/pro';
import { currentIcon, setAppIcon } from '@/lib/app-icon';
import { prefs as kv } from '@/lib/storage';

const PAUSED = 'pro.pausedRules';

type Paused = { bounceThreshold: number | null; dndEnabled: boolean };

// The rules as they were before the trial ended, for the locked view to show what comes back.
export function pausedRules(): Paused | null {
  try {
    const raw = kv.get(PAUSED);
    return raw ? (JSON.parse(raw) as Paused) : null;
  } catch {
    return null;
  }
}

// When the trial ends without a purchase, the advanced alert rules (bounce limit, do not disturb) are
// paused on the relay and remembered here; buying Pro later puts them back as they were.
export function ProSync() {
  const pro = usePro();
  const alerts = useAlerts();
  const update = useUpdatePrefs();
  const sub = alerts.data && 'sub' in alerts.data ? alerts.data.sub : null;
  const unlocked = hasPro(pro);
  const { mutate } = update;

  useEffect(() => {
    if (!sub || pro.kind === 'loading') return;
    const p = sub.prefs;
    const paused = kv.get(PAUSED) || null;
    if (!unlocked && (p.bounceThreshold != null || p.dnd.enabled)) {
      kv.set(PAUSED, JSON.stringify({ bounceThreshold: p.bounceThreshold, dndEnabled: p.dnd.enabled }));
      mutate({ id: sub.id, prefs: { ...p, bounceThreshold: null, dnd: { ...p.dnd, enabled: false } } });
    } else if (unlocked && paused) {
      const r = JSON.parse(paused) as Paused;
      kv.set(PAUSED, '');
      mutate({
        id: sub.id,
        prefs: { ...p, bounceThreshold: r.bounceThreshold, dnd: { ...p.dnd, enabled: r.dndEnabled } },
      });
    }
  }, [sub, unlocked, pro.kind, mutate]);

  // B and C are Pro icons: on the free plan the home screen goes back to A · Wordmark.
  useEffect(() => {
    if (pro.kind === 'free' && currentIcon() !== 'A') setAppIcon('A').catch(() => {});
  }, [pro.kind]);

  return null;
}
