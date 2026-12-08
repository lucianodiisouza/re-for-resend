// Abuse limits for an open relay. Everything here is pure (no env, no database) so it can be tested
// on its own; index.ts, auth.ts and the routes wire it up with the values from env.ts.

export type Take = { ok: true } | { ok: false; retryAfter: number };

// Fixed window counter per key, kept in memory. One relay process serves everything, so there is no
// need for a shared store; a restart forgets the windows, which only ever lets a little more through.
export class RateLimiter {
  private hits = new Map<string, { n: number; at: number }>();
  private limit: number;
  private windowMs: number;
  private now: () => number;
  private maxKeys: number;

  // Past maxKeys keys, expired windows are swept so a flood of distinct keys cannot grow memory.
  // (Plain fields, not parameter properties: tests run with Node's type stripping.)
  constructor(limit: number, windowMs: number, now: () => number = Date.now, maxKeys = 50_000) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
    this.maxKeys = maxKeys;
  }

  take(key: string): Take {
    if (this.limit <= 0) return { ok: true }; // 0 turns the limit off
    const now = this.now();
    const h = this.hits.get(key);
    if (!h || now - h.at >= this.windowMs) {
      if (!h && this.hits.size >= this.maxKeys) this.sweep(now);
      this.hits.set(key, { n: 1, at: now });
      return { ok: true };
    }
    if (h.n >= this.limit) return { ok: false, retryAfter: Math.max(1, Math.ceil((h.at + this.windowMs - now) / 1000)) };
    h.n++;
    return { ok: true };
  }

  get size() {
    return this.hits.size;
  }

  private sweep(now: number) {
    for (const [k, h] of this.hits) if (now - h.at >= this.windowMs) this.hits.delete(k);
  }
}

// Client address behind `hops` trusted proxies (Coolify's Traefik is one). Each proxy appends the address
// it saw, so the entries a client can forge are on the left; the trustworthy one is `hops` from the right.
// With no proxy in front (hops 0) or no header, the socket address is used.
export function clientIp(forwardedFor: string | undefined, socket: string | undefined, hops: number): string {
  if (hops > 0 && forwardedFor) {
    const list = forwardedFor.split(',').map((s) => s.trim()).filter(Boolean);
    const ip = list[list.length - hops] ?? list[0];
    if (ip) return ip;
  }
  return socket ?? 'unknown';
}

export type Quotas = { maxSubscriptionsPerDevice: number; maxDevicesPerTeam: number };
export type QuotaError = { status: 409; error: 'too_many_subscriptions' | 'too_many_devices_for_team'; limit: number };

// Reserving a hook for a team. `exists`: this device already has that team (an update, always allowed).
// `deviceSubs`: subscriptions this device has. `teamDevices`: other active devices subscribed to the team.
export function checkQuota(q: Quotas, s: { exists: boolean; deviceSubs: number; teamDevices: number }): QuotaError | null {
  if (s.exists) return null;
  if (q.maxSubscriptionsPerDevice > 0 && s.deviceSubs >= q.maxSubscriptionsPerDevice)
    return { status: 409, error: 'too_many_subscriptions', limit: q.maxSubscriptionsPerDevice };
  if (q.maxDevicesPerTeam > 0 && s.teamDevices >= q.maxDevicesPerTeam)
    return { status: 409, error: 'too_many_devices_for_team', limit: q.maxDevicesPerTeam };
  return null;
}

// What the hook handler counts in memory instead of writing per event, written out in bulk every few
// seconds. Most webhook traffic is email.sent, which never makes a push and only feeds the bounce rate:
// it is counted here and never stored or queued. Events past a hook's limit are tallied the same way:
// their email.sent/email.bounced still feed the bounce rate (so a burst cannot fake a high rate by
// dropping the denominator), and they are counted as dropped. Every event marks its subscription seen.
export type Tally = { sent: number; bounced: number; dropped: number };

export class EventTally {
  private bySub = new Map<string, Tally>();

  private get(subscriptionId: string) {
    let t = this.bySub.get(subscriptionId);
    if (!t) this.bySub.set(subscriptionId, (t = { sent: 0, bounced: 0, dropped: 0 }));
    return t;
  }

  // An accepted event: email.sent is counted; anything else goes through the queue and is only marked seen.
  accept(subscriptionId: string, type: string) {
    const t = this.get(subscriptionId);
    if (type === 'email.sent') t.sent++;
  }

  // An event past the hook's limit.
  drop(subscriptionId: string, type: string) {
    const t = this.get(subscriptionId);
    if (type === 'email.sent') t.sent++;
    else if (type === 'email.bounced') t.bounced++;
    t.dropped++;
  }

  // Hands over what was tallied and starts over.
  drain(): [string, Tally][] {
    const out = [...this.bySub];
    this.bySub = new Map();
    return out;
  }
}

// hook_id → subscription and signing secret, so a webhook needs no query before its signature is
// checked. Entries live `ttlMs`; the routes that change a secret or remove subscriptions drop them at
// once (one process serves everything). Hooks not connected yet are never cached, so a secret set a
// moment ago works on the next delivery.
export type Hook = { id: string; secret: string };

export class HookCache {
  private map = new Map<string, { hook: Hook; at: number }>();
  private ttlMs: number;
  private max: number;
  private now: () => number;

  constructor(ttlMs: number, max = 50_000, now: () => number = Date.now) {
    this.ttlMs = ttlMs;
    this.max = max;
    this.now = now;
  }

  get(hookId: string): Hook | undefined {
    const e = this.map.get(hookId);
    if (!e) return undefined;
    if (this.now() - e.at >= this.ttlMs) {
      this.map.delete(hookId);
      return undefined;
    }
    return e.hook;
  }

  set(hookId: string, hook: Hook) {
    if (this.ttlMs <= 0) return; // 0 turns the cache off
    this.map.delete(hookId);
    // Full: the oldest entry goes (a Map keeps insertion order).
    if (this.map.size >= this.max) this.map.delete(this.map.keys().next().value!);
    this.map.set(hookId, { hook, at: this.now() });
  }

  delete(hookId: string) {
    this.map.delete(hookId);
  }

  clear() {
    this.map.clear();
  }

  get size() {
    return this.map.size;
  }
}
