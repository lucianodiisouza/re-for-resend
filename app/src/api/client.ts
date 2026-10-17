import { getAccessToken } from '@/auth/tokens';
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
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

type Query = Record<string, string | number | string[] | undefined>;

function buildUrl(path: string, query?: Query) {
  const params: Record<string, string> = {};
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined) params[k] = Array.isArray(v) ? v.join(',') : String(v);
  }
  const q = toQuery(params);
  return API_BASE + path + (q ? `?${q}` : '');
}

export async function api<T>(path: string, init: { method?: string; query?: Query; body?: unknown } = {}): Promise<T> {
  let forceRefresh = false;
  for (let attempt = 0; ; attempt++) {
    await takeSlot();
    const token = await getAccessToken(forceRefresh);
    const res = await fetch(buildUrl(path, init.query), {
      method: init.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    readLimits(res);

    if (res.status === 429 && attempt < MAX_RETRIES) {
      const wait = Number(res.headers.get('retry-after')) || 1;
      pausedUntil = Math.max(pausedUntil, Date.now() + wait * 1000);
      continue;
    }
    if (res.status === 401 && !forceRefresh) {
      forceRefresh = true; // token rejected early (clock skew, revoked key rotation): refresh once
      continue;
    }

    const json = await res.json().catch(() => null);
    if (!res.ok) {
      throw new ApiError(res.status, json?.name ?? 'error', json?.message ?? `HTTP ${res.status}`);
    }
    return json as T;
  }
}
