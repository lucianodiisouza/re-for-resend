import { prefs as kv } from '@/lib/storage';

// In-app stand-in for the relay's contract (EXPO_PUBLIC_RELAY_URL=mock), for working on Pro, trial and
// alert settings without a relay. Not a fake push service and not a store verifier: nothing is ever
// delivered and any non-empty purchase token is accepted. State lives in the local kv store so it
// survives reloads; the trial rule matches the relay's (earliest of the install's and its teams').

const KEY = 'relay.mock';
const DAY = 86_400_000;

type Sub = { id: string; teamRef: string; label: string | null; webhookId: string | null; prefs: unknown };
type State = {
  devices: Record<string, { install: string | null; key: string }>;
  // Trial start per install and per team hash; the earliest of an install's and its teams' wins.
  installs: Record<string, number>;
  teams: Record<string, number>;
  purchases: Record<string, { platform: 'apple' | 'google'; productId: string; purchasedAt: string }>;
  subs: Record<string, Sub[]>;
};

const load = (): State => {
  try {
    const raw = kv.get(KEY);
    if (raw) return JSON.parse(raw) as State;
  } catch {}
  return { devices: {}, installs: {}, teams: {}, purchases: {}, subs: {} };
};
const id = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

class MockError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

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
    s.devices[deviceId] = { install: null, key };
    return save({ deviceId, deviceKey: key });
  }
  const [deviceId, key] = (cred ?? '').split('.');
  const device = deviceId ? s.devices[deviceId] : undefined;
  if (!device || device.key !== key) throw new MockError(401, 'unauthorized');
  const entitlement = () => {
    const start = device.install ? s.installs[device.install] : undefined;
    if (start == null) throw new MockError(409, 'install_unknown');
    const purchase = s.purchases[device.install!] ?? null;
    const endsAt = start + 7 * DAY;
    const active = Date.now() < endsAt;
    const status = purchase ? 'pro' : active ? 'trial' : 'free';
    return {
      status,
      pro: status !== 'free',
      trial: { startedAt: new Date(start).toISOString(), endsAt: new Date(endsAt).toISOString(), active },
      purchase,
      serverTime: new Date().toISOString(),
    };
  };
  const subs = (s.subs[deviceId!] ??= []);
  const view = (x: Sub) => ({
    ...x,
    hookUrl: `https://relay.invalid/hook/${x.id}`,
    connected: !!x.webhookId,
    rulesActive: (() => {
      try {
        return entitlement().pro;
      } catch {
        return false;
      }
    })(),
    lastEventAt: null,
    today: { received: 0, delivered: 0 },
    events: [
      'email.sent',
      'email.bounced',
      'email.complained',
      'email.failed',
      'inbox.email.received',
      'domain.updated',
    ],
  });

  if (path === '/v1/entitlement/install') {
    const install = String(b.installId);
    const hashes = (b.teamHashes ?? []) as string[];
    const start = Math.min(Date.now(), s.installs[install] ?? Infinity, ...hashes.map((h) => s.teams[h] ?? Infinity));
    s.installs[install] = start;
    for (const h of hashes) s.teams[h] = Math.min(s.teams[h] ?? Infinity, start);
    device.install = install;
    return save(entitlement());
  }
  if (path === '/v1/entitlement') return entitlement() as T;
  if (path.startsWith('/v1/purchases/')) {
    if (!device.install) throw new MockError(409, 'install_unknown');
    const token: string | undefined =
      b.signedTransaction ?? b.purchaseToken ?? b.apple?.[0] ?? b.google?.[0]?.purchaseToken;
    if (!token) {
      if (path.endsWith('/restore')) return { ...entitlement(), restored: 0 } as T;
      throw new MockError(422, 'invalid_transaction');
    }
    s.purchases[device.install] ??= {
      platform: path.endsWith('/google') || b.google?.length ? 'google' : 'apple',
      productId: 'dev.oprimo.re.pro',
      purchasedAt: new Date().toISOString(),
    };
    return save({ ...entitlement(), ...(path.endsWith('/restore') ? { restored: 1 } : {}) });
  }
  if (path === '/v1/devices/me' && method === 'DELETE') {
    delete s.devices[deviceId!];
    delete s.subs[deviceId!];
    return save(undefined);
  }
  if (path.startsWith('/v1/devices/me')) return { ok: true } as T;
  if (path === '/v1/subscriptions' && method === 'GET') return subs.map(view) as T;
  if (path === '/v1/subscriptions' && method === 'POST') {
    let sub = subs.find((x) => x.teamRef === b.teamRef);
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
