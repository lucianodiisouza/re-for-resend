import * as SecureStore from 'expo-secure-store';

import { API_BASE, OAUTH_CLIENT_ID, USER_AGENT } from '@/lib/config';
import { toQuery } from '@/lib/qs';

// Refresh tokens rotate on every use and reusing an old one can revoke the whole grant,
// so every refresh goes through one in-flight promise and the new token is persisted
// before anything else happens. Widgets never refresh (see HANDOFF > Widget e token).

const REFRESH_KEY = 'oauth.refresh';
const ACCESS_KEY = 'oauth.access';
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

type TokenResponse = { access_token: string; refresh_token: string; expires_in: number; scope: string };
type Access = { token: string; expiresAt: number; scope: string };

export class SessionExpiredError extends Error {
  constructor() {
    super('session expired');
  }
}

let access: Access | null = null;
let inflight: Promise<Access> | null = null;
let onExpired: (() => void) | null = null;

export function setOnExpired(fn: () => void) {
  onExpired = fn;
}

export async function hasSession() {
  return (await SecureStore.getItemAsync(REFRESH_KEY, opts)) != null;
}

async function persist(res: TokenResponse): Promise<Access> {
  await SecureStore.setItemAsync(REFRESH_KEY, res.refresh_token, opts);
  const next = { token: res.access_token, expiresAt: Date.now() + res.expires_in * 1000, scope: res.scope };
  access = next;
  await SecureStore.setItemAsync(ACCESS_KEY, JSON.stringify(next), opts);
  return next;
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

export async function exchangeCode(code: string, verifier: string, redirectUri: string) {
  const res = await tokenRequest({
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    redirect_uri: redirectUri,
  });
  return persist(res);
}

function refresh(): Promise<Access> {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const rt = await SecureStore.getItemAsync(REFRESH_KEY, opts);
      if (!rt) throw new SessionExpiredError();
      return await persist(await tokenRequest({ grant_type: 'refresh_token', refresh_token: rt }));
    } catch (e) {
      if (e instanceof SessionExpiredError) {
        await clearTokens();
        onExpired?.();
      }
      throw e;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

// Returns a token with at least a minute left, refreshing when needed.
export async function getAccessToken(force = false): Promise<string> {
  if (!access && !force) {
    const saved = await SecureStore.getItemAsync(ACCESS_KEY, opts);
    if (saved) access = JSON.parse(saved);
  }
  if (!force && access && access.expiresAt - Date.now() > 60_000) return access.token;
  return (await refresh()).token;
}

// "Sending access" on Resend's consent screen grants only emails:send; everything but sending then fails.
export async function isLimited(): Promise<boolean> {
  if (!access) {
    const saved = await SecureStore.getItemAsync(ACCESS_KEY, opts);
    if (saved) access = JSON.parse(saved);
  }
  const scopes = (access?.scope ?? '').split(/\s+/).filter(Boolean);
  return scopes.length > 0 && !scopes.includes('full_access');
}

export async function clearTokens() {
  access = null;
  await SecureStore.deleteItemAsync(REFRESH_KEY, opts);
  await SecureStore.deleteItemAsync(ACCESS_KEY, opts);
}

export async function revoke() {
  const rt = await SecureStore.getItemAsync(REFRESH_KEY, opts);
  await clearTokens();
  if (!rt) return;
  // Best effort: revoking the refresh token revokes the grant on Resend's side.
  await fetch(`${API_BASE}/oauth/revoke`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT },
    body: toQuery({ client_id: OAUTH_CLIENT_ID, token: rt, token_type_hint: 'refresh_token' }),
  }).catch(() => {});
}

// The access token is a JWT whose payload carries team_id; it is the only team identity the API gives.
export async function teamId(): Promise<string | null> {
  try {
    const token = await getAccessToken();
    const part = token.split('.')[1] ?? '';
    const json = atob(
      part
        .replace(/-/g, '+')
        .replace(/_/g, '/')
        .padEnd(Math.ceil(part.length / 4) * 4, '='),
    );
    const claims = JSON.parse(json) as { team_id?: unknown };
    return typeof claims.team_id === 'string' ? claims.team_id : null;
  } catch {
    return null;
  }
}
