import { getAccessToken } from '@/auth/tokens';
import { pathTemplate, track } from '@/lib/analytics';
import { API_BASE, USER_AGENT } from '@/lib/config';
import { toQuery } from '@/lib/qs';

// The 10 req/s limit is per team and shared with the user's production traffic, so the app
// caps itself well below it: one request every 250 ms (4/s), and it backs off when Resend
// reports few remaining requests or answers 429.

const MIN_GAP_MS = 250;
const MAX_RETRIES = 2;

let nextSlot = 0;
let pausedUntil = 0;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function takeSlot() {
  const now = Date.now();
  const at = Math.max(now, nextSlot, pausedUntil);
  nextSlot = at + MIN_GAP_MS;
  if (at > now) await sleep(at - now);
}

// What the last responses said about the team's limits, plus when this app made its own requests.
// Read by the API usage screen; nothing here is persisted.
export type Usage = {
  limit: number | null;
  remaining: number | null;
  reset: number | null;
  dailyQuota: number | null;
  monthlyQuota: number | null;
  at: number | null;
  mine: number[];
};

const usage: Usage = {
  limit: null,
  remaining: null,
  reset: null,
  dailyQuota: null,
  monthlyQuota: null,
  at: null,
  mine: [],
};
const listeners = new Set<() => void>();
let snapshot = { ...usage };

export const usageStore = {
  get: () => snapshot,
  subscribe: (fn: () => void) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

function num(v: string | null) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function readLimits(res: Response) {
  const now = Date.now();
  usage.mine = [...usage.mine.filter((t) => now - t < 60_000), now];
  usage.limit = num(res.headers.get('ratelimit-limit')) ?? usage.limit;
  usage.remaining = num(res.headers.get('ratelimit-remaining')) ?? usage.remaining;
  usage.reset = num(res.headers.get('ratelimit-reset')) ?? usage.reset;
  usage.dailyQuota = num(res.headers.get('x-resend-daily-quota')) ?? usage.dailyQuota;
  usage.monthlyQuota = num(res.headers.get('x-resend-monthly-quota')) ?? usage.monthlyQuota;
  usage.at = now;
  snapshot = { ...usage };
  listeners.forEach((fn) => fn());

  const rawRemaining = res.headers.get('ratelimit-remaining');
  if (rawRemaining == null) return;
  const remaining = Number(rawRemaining);
  const reset = Number(res.headers.get('ratelimit-reset') ?? 1);
  if (remaining <= 2 && Number.isFinite(reset)) {
    pausedUntil = Math.max(pausedUntil, Date.now() + Math.max(reset, 1) * 1000);
  }
  // The banner only shows a pause long enough to notice; the routine 250 ms spacing stays silent.
  if (pausedUntil - Date.now() > 1500) setNet({ pausedUntil });
}

// status 0 means the request never got an answer (offline, DNS, timeout).
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public method = 'GET',
    public path = '',
  ) {
    super(message);
  }
}

// Connection and rate-limit state for the banners: offline until any request gets an answer,
// paused while the team's limit makes the client wait.
export type NetState = { offline: boolean; lastOk: number | null; pausedUntil: number };
let net: NetState = { offline: false, lastOk: null, pausedUntil: 0 };
const netListeners = new Set<() => void>();

function setNet(patch: Partial<NetState>) {
  const next = { ...net, ...patch };
  if (next.offline === net.offline && next.lastOk === net.lastOk && next.pausedUntil === net.pausedUntil) return;
  if (next.offline !== net.offline) track(next.offline ? 'went_offline' : 'back_online');
  net = next;
  netListeners.forEach((fn) => fn());
}

export const netStore = {
  get: () => net,
  subscribe: (fn: () => void) => {
    netListeners.add(fn);
    return () => netListeners.delete(fn);
  },
};

type Query = Record<string, string | number | string[] | undefined>;

function buildUrl(path: string, query?: Query) {
  const params: Record<string, string> = {};
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined) params[k] = Array.isArray(v) ? v.join(',') : String(v);
  }
  const q = toQuery(params);
  return API_BASE + path + (q ? `?${q}` : '');
}

export async function api<T>(
  path: string,
  init: { method?: string; query?: Query; body?: unknown; team?: string } = {},
): Promise<T> {
  let forceRefresh = false;
  for (let attempt = 0; ; attempt++) {
    await takeSlot();
    const method = init.method ?? 'GET';
    const token = await getAccessToken(forceRefresh, init.team);
    let res: Response;
    try {
      res = await fetch(buildUrl(path, init.query), {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
          ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: init.body ? JSON.stringify(init.body) : undefined,
      });
    } catch (e) {
      setNet({ offline: true });
      throw new ApiError(0, 'network', e instanceof Error ? e.message : 'network error', method, path);
    }
    setNet({ offline: false, lastOk: Date.now() });
    readLimits(res);

    if (res.status === 429 && attempt < MAX_RETRIES) {
      if (attempt === 0) track('rate_limited', { method, path: pathTemplate(path) });
      const wait = Number(res.headers.get('retry-after')) || 1;
      pausedUntil = Math.max(pausedUntil, Date.now() + wait * 1000);
      setNet({ pausedUntil });
      continue;
    }
    if (res.status === 401 && !forceRefresh) {
      forceRefresh = true; // token rejected early (clock skew, revoked key rotation): refresh once
      continue;
    }

    const json = await res.json().catch(() => null);
    if (!res.ok) {
      track('api_error', { status: res.status, code: json?.name ?? 'error', method, path: pathTemplate(path) });
      throw new ApiError(res.status, json?.name ?? 'error', json?.message ?? `HTTP ${res.status}`, method, path);
    }
    return json as T;
  }
}
