import { prefs as kv } from '@/lib/storage';

// In-app stand-in for the relay's contract (EXPO_PUBLIC_RELAY_URL=mock), for working on alert settings
// without a relay. Not a fake push service: nothing is ever delivered. State lives in the local kv
// store so it survives reloads.

const KEY = 'relay.mock';

type Sub = { id: string; teamRef: string; label: string | null; webhookId: string | null; prefs: unknown };
type State = {
  devices: Record<string, { key: string }>;
  subs: Record<string, Sub[]>;
};

const load = (): State => {
  try {
    const raw = kv.get(KEY);
    if (raw) return JSON.parse(raw) as State;
  } catch {}
  return { devices: {}, subs: {} };
};
const id = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

class MockError extends Error {
  constructor(
    public status: number,
    message: string,
    public detail: { retryAfter?: number; limit?: number } = {},
  ) {
    super(message);
  }
}

// Same default as the relay's MAX_SUBSCRIPTIONS_PER_DEVICE.
const MAX_SUBS = 10;

export async function mockRelay<T>(path: string, method: string, body: unknown, cred: string | null): Promise<T> {
  await new Promise((r) => setTimeout(r, 250));
  const s = load();
  const b = (body ?? {}) as Record<string, any>;
  const save = <R>(r: R) => {
    kv.set(KEY, JSON.stringify(s));
    return r as unknown as T;
  };
  if (path === '/v1/devices' && method === 'POST') {
    const deviceId = '00000000-0000-4000-8000-' + id().padEnd(12, '0').slice(0, 12);
    const key = id();
    s.devices[deviceId] = { key };
    return save({ deviceId, deviceKey: key });
  }
  const [deviceId, key] = (cred ?? '').split('.');
  const device = deviceId ? s.devices[deviceId] : undefined;
  if (!device || device.key !== key) throw new MockError(401, 'unauthorized');
  const subs = (s.subs[deviceId!] ??= []);
  const view = (x: Sub) => ({
    ...x,
    hookUrl: `https://relay.invalid/hook/${x.id}`,
    connected: !!x.webhookId,
    lastEventAt: null,
    today: { received: 0, delivered: 0 },
    events: [
      'email.sent',
      'email.bounced',
      'email.complained',
      'email.failed',
      'inbox.email.received',
      'domain.updated',
      'email.delivery_delayed',
      'email.suppressed',
      'domain.deleted',
      'inbox.thread.assigned',
    ],
  });

  if (path === '/v1/devices/me' && method === 'DELETE') {
    delete s.devices[deviceId!];
    delete s.subs[deviceId!];
    return save(undefined);
  }
  if (path.startsWith('/v1/devices/me')) return { ok: true } as T;
  if (path === '/v1/subscriptions' && method === 'GET') return subs.map(view) as T;
  if (path === '/v1/subscriptions' && method === 'POST') {
    let sub = subs.find((x) => x.teamRef === b.teamRef);
    if (!sub && subs.length >= MAX_SUBS) throw new MockError(409, 'too_many_subscriptions', { limit: MAX_SUBS });
    if (!sub)
      subs.push((sub = { id: id(), teamRef: b.teamRef, label: b.label ?? null, webhookId: null, prefs: b.prefs }));
    return save(view(sub));
  }
  const m = path.match(/^\/v1\/subscriptions\/([^/]+)(\/webhook)?$/);
  const sub = m && subs.find((x) => x.id === m[1]);
  if (!sub) throw new MockError(404, 'not_found');
  if (m[2]) {
    sub.webhookId = b.webhookId;
    return save({ ok: true });
  }
  if (method === 'DELETE') {
    s.subs[deviceId!] = subs.filter((x) => x !== sub);
    return save(undefined);
  }
  if (b.prefs) sub.prefs = b.prefs;
  if (b.label !== undefined) sub.label = b.label;
  return save(view(sub));
}
