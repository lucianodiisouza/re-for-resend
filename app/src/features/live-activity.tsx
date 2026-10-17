import { requireOptionalNativeModule } from 'expo';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import i18n from '@/i18n';
import { broadcastGroup, useBroadcast, useSegmentCounts } from '@/features/audience';
import { parseApiDate } from '@/features/emails';
import { hasPro, usePro } from '@/features/pro';
import type { Broadcast } from '@/api/resend';

// Broadcast Live Activity (re: Pro): lock screen and Dynamic Island while a broadcast sends.
// Native side: native/ReLiveActivity.swift; views: targets/widget/LiveActivity.swift.
// The app is the only writer for now, so the activity is kept current while the app runs and is
// marked stale after 30 min otherwise. Push updates from the relay would keep it live in background.

type State = {
  status: 'sending' | 'sent' | 'canceled' | 'failed';
  sent?: number | null;
  total?: number | null;
  deliveryRate?: number | null;
  openRate?: number | null;
  bounceRate?: number | null;
};

type Native = {
  isSupported(): boolean;
  running(): string[];
  start(id: string, name: string, lang: string, startedAt: number, state: State): Promise<boolean>;
  update(id: string, state: State): Promise<void>;
  end(id: string, state: State): Promise<void>;
};

const native = Platform.OS === 'ios' ? requireOptionalNativeModule<Native>('ReLiveActivity') : null;

function stateOf(b: Broadcast, total: number | undefined): State {
  const g = broadcastGroup(b.status);
  const status = g === 'sent' ? 'sent' : g === 'canceled' ? 'canceled' : g === 'sending' ? 'sending' : 'failed';
  return { status, total: total ?? null };
}

// Called from the broadcast screen: a broadcast in flight gets an activity (once), and the running
// bridge below keeps it current.
export function useBroadcastActivity(b: Broadcast | undefined, total: number | undefined) {
  const pro = hasPro(usePro());
  const sending = !!b && broadcastGroup(b.status) === 'sending';
  useEffect(() => {
    if (!native || !b || !sending || !pro || !native.isSupported()) return;
    const startedAt = b.sent_at ? parseApiDate(b.sent_at) : Date.now();
    native.start(b.id, b.name || b.subject || 'Broadcast', i18n.language, startedAt, stateOf(b, total)).catch(() => {});
  }, [b, sending, pro, total]);
}

// One per running activity: polls the broadcast (useBroadcast refetches every 15 s while it sends)
// and ends the activity with its final state.
function Tracker({ id }: { id: string }) {
  const q = useBroadcast(id);
  const counts = useSegmentCounts();
  const b = q.data;
  const total = b?.segment_id ? counts.data?.by[b.segment_id] : undefined;
  useEffect(() => {
    if (!native || !b) return;
    const s = stateOf(b, total);
    (s.status === 'sending' ? native.update(id, s) : native.end(id, s)).catch(() => {});
  }, [id, b, total]);
  return null;
}

export function LiveActivityBridge() {
  const [live, setLive] = useState(() => native?.running().join(',') ?? '');
  // Activities started during this session show up on the next check.
  useEffect(() => {
    if (!native) return;
    const t = setInterval(() => setLive(native.running().join(',')), 15_000);
    return () => clearInterval(t);
  }, []);
  if (!live) return null;
  return live.split(',').map((id) => <Tracker key={id} id={id} />);
}
