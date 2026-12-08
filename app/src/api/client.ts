import { activeTeam, getAccessToken } from '@/auth/tokens';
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

// Two lanes share the slots: what the user is waiting on (opening a screen, searching) goes before
// background work (widget feed, prefetch, details nobody opened yet). A request whose signal aborts
// while it waits (search keystroke replaced, screen left, team switched) gives its slot back unspent.
export type Priority = 'user' | 'background';
type Waiter = { resolve: () => void; reject: (e: unknown) => void; signal?: AbortSignal; onAbort?: () => void };
const lanes: Record<Priority, Waiter[]> = { user: [], background: [] };
let pumping = false;

const aborted = (method: string, path: string) => new ApiError(0, 'aborted', 'request cancelled', method, path);

function takeSlot(priority: Priority, signal: AbortSignal | undefined, method: string, path: string) {
  if (signal?.aborted) return Promise.reject(aborted(method, path));
  return new Promise<void>((resolve, reject) => {
    const w: Waiter = { resolve, reject, signal };
    if (signal) {
      w.onAbort = () => {
        for (const lane of Object.values(lanes)) {
          const i = lane.indexOf(w);
          if (i >= 0) lane.splice(i, 1);
        }
        reject(aborted(method, path));
      };
      signal.addEventListener('abort', w.onAbort, { once: true });
    }
    lanes[priority].push(w);
    void pump();
  });
}

async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    while (lanes.user.length || lanes.background.length) {
      // Re-read every turn: a 429 or a low ratelimit-remaining can push pausedUntil while waiting.
      const wait = Math.max(nextSlot, pausedUntil) - Date.now();
      if (wait > 0) {
        await sleep(wait);
        continue;
      }
      const w = lanes.user.shift() ?? lanes.background.shift();
      if (!w) break;
      if (w.signal && w.onAbort) w.signal.removeEventListener('abort', w.onAbort);
      nextSlot = Date.now() + MIN_GAP_MS;
      w.resolve();
    }
  } finally {
    pumping = false;
  }
}

// Per-request context for the API functions in resend.ts / inboxes.ts without threading a parameter
// through each of them: a query wraps its fetch in withReq({ signal, priority }, () => listX()), and
// api() reads it synchronously when called. So the API call must happen before the first await in fn
// (true for every API function, which returns api(...) directly).
export type Req = { signal?: AbortSignal; priority?: Priority };
let ambient: Req | undefined;

// The request context in effect right now. A function that makes several calls reads it before its
// first await and passes it on, since the ambient context is gone after the await.
export const currentReq = (): Req => ({ ...ambient });

export function withReq<T>(req: Req, fn: () => Promise<T>): Promise<T> {
  const prev = ambient;
  ambient = req;
  try {
    return fn();
  } finally {
    ambient = prev;
  }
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

// retry-after is seconds or an HTTP date; anything else waits a second.
function retryAfter(v: string | null) {
  const n = Number(v);
  if (v && Number.isFinite(n) && n >= 0) return Math.max(n, 1);
  const at = v ? Date.parse(v) : NaN;
  return Number.isFinite(at) ? Math.max((at - Date.now()) / 1000, 1) : 1;
}

export async function api<T>(
  path: string,
  init: { method?: string; query?: Query; body?: unknown; team?: string; headers?: Record<string, string> } & Req = {},
): Promise<T> {
  const { signal, priority = 'user' } = { ...ambient, ...init };
  const method = init.method ?? 'GET';
  // An explicit team (push actions, widgets) is used as given; otherwise the one active right now. The
  // request stays bound to it: if the user switches teams while it waits for a slot, it is dropped
  // instead of being sent with the new team's token and landing in the new team's cache.
  const team = init.team ?? activeTeam() ?? undefined;
  // A FormData body (file upload) goes as is, and fetch sets its multipart boundary.
  const form = typeof FormData !== 'undefined' && init.body instanceof FormData;
  let forceRefresh = false;
  let retried401 = false;
  for (let attempt = 0; ; attempt++) {
    await takeSlot(priority, signal, method, path);
    if (!init.team && team && activeTeam() !== team) throw aborted(method, path);
    const token = await getAccessToken(forceRefresh, team);
    let res: Response;
    try {
      res = await fetch(buildUrl(path, init.query), {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
          ...(init.body && !form ? { 'Content-Type': 'application/json' } : {}),
          ...init.headers,
        },
        body: form ? (init.body as FormData) : init.body ? JSON.stringify(init.body) : undefined,
        signal,
      });
    } catch (e) {
      if (signal?.aborted) throw aborted(method, path);
      setNet({ offline: true });
      throw new ApiError(0, 'network', e instanceof Error ? e.message : 'network error', method, path);
    }
    setNet({ offline: false, lastOk: Date.now() });
    readLimits(res);

    if (res.status === 429 && attempt < MAX_RETRIES) {
      if (attempt === 0) track('rate_limited', { method, path: pathTemplate(path) });
      const wait = retryAfter(res.headers.get('retry-after'));
      pausedUntil = Math.max(pausedUntil, Date.now() + wait * 1000);
      setNet({ pausedUntil });
      continue;
    }
    if (res.status === 401 && !retried401) {
      // Token rejected early (clock skew, revoked key rotation): try once more. If another request already
      // refreshed it meanwhile, the new token is used as is; only a token still unchanged is refreshed, since
      // every extra rotation risks invalid_grant.
      retried401 = true;
      forceRefresh = (await getAccessToken(false, team)) === token;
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
