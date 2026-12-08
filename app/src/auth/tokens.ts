import * as SecureStore from 'expo-secure-store';

import { API_BASE, OAUTH_CLIENT_ID, USER_AGENT } from '@/lib/config';
import { toQuery } from '@/lib/qs';

// One OAuth grant per Resend team, all in the Keychain, plus which team is active.
// Refresh tokens rotate on every use and reusing an old one can revoke the whole grant,
// so every refresh of a grant goes through one in-flight promise and the new token is persisted
// before anything else happens. Widgets never refresh (see HANDOFF > Widget e token).

const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
const TEAMS_KEY = 'oauth.teams';
const ACTIVE_KEY = 'oauth.active';
const refreshKey = (team: string) => `oauth.refresh.${team}`;
const accessKey = (team: string) => `oauth.access.${team}`;
// Before multiple teams there was a single grant under these keys; it moves on first read.
const LEGACY_REFRESH = 'oauth.refresh';
const LEGACY_ACCESS = 'oauth.access';

type TokenResponse = { access_token: string; refresh_token: string; expires_in: number; scope: string };
// refreshAt: when to renew. A minute before expiry, or halfway through for a token that lives two minutes
// or less, so a short-lived token is not renewed before every request. Older saved tokens lack it.
type Access = { token: string; expiresAt: number; scope: string; refreshAt?: number };

const refreshAtFor = (now: number, ttlMs: number) => now + Math.max(ttlMs - 60_000, ttlMs / 2);

export class SessionExpiredError extends Error {
  constructor() {
    super('session expired');
  }
}

// The Keychain index is read once; callers during that read wait for it instead of seeing no teams.
let loading: Promise<void> | null = null;
let teams: string[] = [];
let active: string | null = null;
const access = new Map<string, Access>();
const inflight = new Map<string, Promise<Access>>();
let onExpired: ((team: string) => void) | null = null;

// Called with the team whose grant died (refresh rejected); the auth layer decides where to go next.
export function setOnExpired(fn: (team: string) => void) {
  onExpired = fn;
}

function claimsOf(token: string): Record<string, unknown> | null {
  try {
    const part = token.split('.')[1] ?? '';
    const json = atob(
      part
        .replace(/-/g, '+')
        .replace(/_/g, '/')
        .padEnd(Math.ceil(part.length / 4) * 4, '='),
    );
    const claims = JSON.parse(json) as unknown;
    return claims && typeof claims === 'object' ? (claims as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// The access token is a JWT whose payload carries team_id; it is the only team identity the API gives.
function teamOf(token: string): string | null {
  const teamId = claimsOf(token)?.team_id;
  return typeof teamId === 'string' ? teamId : null;
}

// String claims of the active team's saved access token (no refresh). Connected apps looks for the grant
// id among them to tell which grant is this device's; the claim's name isn't documented.
export async function activeTokenClaimValues(): Promise<string[]> {
  await load();
  const a = active ? await cached(active) : null;
  const claims = a ? claimsOf(a.token) : null;
  return claims ? Object.values(claims).filter((v): v is string => typeof v === 'string') : [];
}

async function saveIndex() {
  await SecureStore.setItemAsync(TEAMS_KEY, JSON.stringify(teams), opts);
  if (active) await SecureStore.setItemAsync(ACTIVE_KEY, active, opts);
  else await SecureStore.deleteItemAsync(ACTIVE_KEY, opts);
}

function load() {
  // A failed read (Keychain locked before the first unlock) is tried again by the next caller.
  loading ??= readIndex().catch((e: unknown) => {
    loading = null;
    throw e;
  });
  return loading;
}

async function readIndex() {
  teams = JSON.parse((await SecureStore.getItemAsync(TEAMS_KEY, opts)) ?? '[]');
  active = await SecureStore.getItemAsync(ACTIVE_KEY, opts);

  const legacyRt = await SecureStore.getItemAsync(LEGACY_REFRESH, opts);
  if (legacyRt) {
    const legacy = await SecureStore.getItemAsync(LEGACY_ACCESS, opts);
    const a = legacy ? (JSON.parse(legacy) as Access) : null;
    const team = (a && teamOf(a.token)) ?? 'legacy';
    await SecureStore.setItemAsync(refreshKey(team), legacyRt, opts);
    if (legacy) await SecureStore.setItemAsync(accessKey(team), legacy, opts);
    if (!teams.includes(team)) teams.push(team);
    active = active ?? team;
    await saveIndex();
    await SecureStore.deleteItemAsync(LEGACY_REFRESH, opts);
    await SecureStore.deleteItemAsync(LEGACY_ACCESS, opts);
  }
  if (active && !teams.includes(active)) active = teams[0] ?? null;
}

export async function hasSession() {
  await load();
  return active != null;
}

// The active team as last loaded (null until the Keychain index is read). Synchronous, for the API client.
export const activeTeam = () => active;

export async function listTeams() {
  await load();
  return { teams: [...teams], active };
}

export async function setActiveTeam(team: string) {
  await load();
  if (!teams.includes(team)) return;
  active = team;
  await saveIndex();
}

async function persist(res: TokenResponse, expected?: string): Promise<{ team: string; access: Access }> {
  const now = Date.now();
  const ttl = res.expires_in * 1000;
  const next = { token: res.access_token, expiresAt: now + ttl, scope: res.scope, refreshAt: refreshAtFor(now, ttl) };
  const team = teamOf(res.access_token) ?? expected ?? 'legacy';
  await SecureStore.setItemAsync(refreshKey(team), res.refresh_token, opts);
  await SecureStore.setItemAsync(accessKey(team), JSON.stringify(next), opts);
  access.set(team, next);
  return { team, access: next };
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(`${API_BASE}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT },
    body: toQuery({ client_id: OAUTH_CLIENT_ID, ...body }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (json.error === 'invalid_grant' || json.error === 'invalid_client') throw new SessionExpiredError();
    throw new Error(`token endpoint ${res.status}: ${json.error ?? 'unknown'}`);
  }
  return json as TokenResponse;
}

// A finished sign-in adds the team (or replaces its grant, revoking the old one) and makes it active.
export async function exchangeCode(code: string, verifier: string, redirectUri: string) {
  await load();
  const res = await tokenRequest({
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    redirect_uri: redirectUri,
  });
  const incoming = teamOf(res.access_token) ?? 'legacy';
  const oldRt = teams.includes(incoming) ? await SecureStore.getItemAsync(refreshKey(incoming), opts) : null;
  const { team } = await persist(res);
  if (oldRt && oldRt !== res.refresh_token) void revokeToken(oldRt);
  if (!teams.includes(team)) teams.push(team);
  active = team;
  await saveIndex();
  return team;
}

function refresh(team: string): Promise<Access> {
  const running = inflight.get(team);
  if (running) return running;
  const p = (async () => {
    try {
      const rt = await SecureStore.getItemAsync(refreshKey(team), opts);
      if (!rt) throw new SessionExpiredError();
      return (await persist(await tokenRequest({ grant_type: 'refresh_token', refresh_token: rt }), team)).access;
    } catch (e) {
      if (e instanceof SessionExpiredError) {
        await forget(team);
        onExpired?.(team);
      }
      throw e;
    } finally {
      inflight.delete(team);
    }
  })();
  inflight.set(team, p);
  return p;
}

async function cached(team: string): Promise<Access | null> {
  const mem = access.get(team);
  if (mem) return mem;
  const saved = await SecureStore.getItemAsync(accessKey(team), opts);
  if (!saved) return null;
  const a = JSON.parse(saved) as Access;
  access.set(team, a);
  return a;
}

// Returns a token for the active team (or the one given, e.g. a push action for another saved team) with
// time left, refreshing when needed (see Access.refreshAt).
export async function getAccessToken(force = false, forTeam?: string): Promise<string> {
  await load();
  const team = forTeam ?? active;
  if (forTeam && !teams.includes(forTeam)) throw new SessionExpiredError();
  if (!team) throw new SessionExpiredError();
  const a = force ? null : await cached(team);
  if (a && Date.now() < (a.refreshAt ?? a.expiresAt - 60_000)) return a.token;
  return (await refresh(team)).token;
}

// Drops a team's grant from this device; the active team moves to another saved one, if any.
async function forget(team: string) {
  access.delete(team);
  await SecureStore.deleteItemAsync(refreshKey(team), opts);
  await SecureStore.deleteItemAsync(accessKey(team), opts);
  teams = teams.filter((t) => t !== team);
  if (active === team) active = teams[0] ?? null;
  await saveIndex();
}

async function revokeToken(rt: string) {
  // Best effort: revoking the refresh token revokes the grant on Resend's side.
  await fetch(`${API_BASE}/oauth/revoke`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT },
    body: toQuery({ client_id: OAUTH_CLIENT_ID, token: rt, token_type_hint: 'refresh_token' }),
  }).catch(() => {});
}

// Signs one team out: revokes its grant on Resend and removes it here. Defaults to the active team.
export async function revoke(team?: string) {
  await load();
  const t = team ?? active;
  if (!t) return;
  const rt = await SecureStore.getItemAsync(refreshKey(t), opts);
  await forget(t);
  if (rt) await revokeToken(rt);
}

export async function teamId(): Promise<string | null> {
  await load();
  return active;
}

// "Sending access" on Resend's consent screen grants only emails:send; everything but sending then fails.
export async function isLimited(): Promise<boolean> {
  await load();
  const a = active ? await cached(active) : null;
  const scopes = (a?.scope ?? '').split(/\s+/).filter(Boolean);
  return scopes.length > 0 && !scopes.includes('full_access');
}
