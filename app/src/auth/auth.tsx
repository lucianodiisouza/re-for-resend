import { useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { toast } from '@/components/toast';
import { teardownTeamAlerts } from '@/features/alerts';
import { teamName } from '@/features/team-names';
import i18n from '@/i18n';
import { track } from '@/lib/analytics';
import { forgetCache, persistCache, restoreCache } from '@/lib/query';
import { API_BASE, OAUTH_CLIENT_ID, OAUTH_SCOPE } from '@/lib/config';
import { readQuery, toQuery } from '@/lib/qs';
import { createPkce } from './pkce';
import { exchangeCode, isLimited, listTeams, revoke, SessionExpiredError, setActiveTeam, setOnExpired, teamId } from './tokens';

WebBrowser.maybeCompleteAuthSession();

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn';
export type SignInError = 'cancelled' | 'denied' | 'state' | 'network' | 'expired';

type AuthValue = {
  status: AuthStatus;
  expired: boolean; // the last session ended on its own (refresh failed), not by signing out
  limited: boolean; // signed in with "Sending access" (emails:send) instead of full access
  teams: string[]; // team ids with a saved grant on this device
  team: string | null; // the active one
  signIn: () => Promise<SignInError | null>; // also how another team is added
  signOut: () => Promise<void>; // signs the active team out; another saved team takes over
  switchTeam: (team: string) => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

// re://oauth/callback in a dev/store build; exp://127.0.0.1:8081/--/oauth/callback in Expo Go.
// Every value here must be registered as a redirect URI for the client.
export const redirectUri = () => Linking.createURL('oauth/callback');

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [expired, setExpired] = useState(false);
  const [limited, setLimited] = useState(false);
  const [teams, setTeams] = useState<string[]>([]);
  const [team, setTeam] = useState<string | null>(null);
  const current = useRef<string | null>(null);
  const known = useRef<string[]>([]);
  const stopPersisting = useRef<(() => void) | null>(null);

  // Mirrors the Keychain index into state. Every cached query belongs to one team, so when the active
  // team changes its requests in flight are cancelled, its cache is saved and set aside, and the next
  // team's saved cache comes back (synchronously, before the screens render again). A team that left
  // the device (signed out, grant expired) takes its saved cache with it.
  const sync = useCallback(async () => {
    const index = await listTeams();
    for (const gone of known.current.filter((t) => !index.teams.includes(t))) forgetCache(gone);
    known.current = index.teams;
    const switched = current.current !== index.active;
    if (switched) {
      stopPersisting.current?.();
      stopPersisting.current = null;
      if (current.current && !index.teams.includes(current.current)) forgetCache(current.current);
      await queryClient.cancelQueries();
      // Not queryClient.clear(): a mounted screen keeps the query it observes, so after a clear() it goes
      // on showing the old team's data until something re-renders it. Reset in place instead: its
      // observers see it empty, the next team's saved cache fills it, and what is on screen refetches.
      const cache = queryClient.getQueryCache();
      for (const q of cache.getAll()) {
        if (q.getObserversCount() > 0) q.reset();
        else cache.remove(q);
      }
      queryClient.getMutationCache().clear();
      if (index.active) {
        restoreCache(index.active);
        stopPersisting.current = persistCache(index.active);
      }
    }
    const limitedNow = index.active ? await isLimited() : false;
    // A send-only team can't read anything: the screens still mounted would only collect 401s.
    if (switched && index.active && !limitedNow) void queryClient.refetchQueries({ type: 'active', stale: true });
    current.current = index.active;
    setTeams(index.teams);
    setTeam(index.active);
    setLimited(limitedNow);
    return index;
  }, [queryClient]);

  useEffect(() => {
    (async () => {
      const index = await sync();
      setStatus(index.active ? 'signedIn' : 'signedOut');
    })();
    // A dead grant takes its team off this device; with no team left, the session ended on its own.
    setOnExpired(async (gone) => {
      const index = await sync();
      track('session_expired', { remaining_teams: index.teams.length });
      if (!index.active) {
        setExpired(true);
        setStatus('signedOut');
        return;
      }
      // Another saved team took over: say so, or its data would show up with no explanation.
      toast(i18n.t('login.teamExpired', { name: teamName(gone) }), { kind: 'warn', ms: 6000 });
    });
  }, [sync]);

  const signIn = useCallback(async (): Promise<SignInError | null> => {
    const before = (await listTeams()).teams.length;
    track('sign_in_started', { team_count: before });
    const failed = (reason: SignInError) => {
      track('sign_in_failed', { reason, team_count: before });
      return reason;
    };
    const { verifier, challenge, state } = await createPkce();
    const redirect = redirectUri();
    const url = `${API_BASE}/oauth/authorize?${toQuery({
      client_id: OAUTH_CLIENT_ID,
      response_type: 'code',
      redirect_uri: redirect,
      scope: OAUTH_SCOPE,
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    })}`;

    // ASWebAuthenticationSession / Custom Tabs: the user sees Resend's own login and consent.
    const result = await WebBrowser.openAuthSessionAsync(url, redirect);
    if (result.type !== 'success') return failed('cancelled');

    const params = readQuery(result.url);
    if (params.error) return failed(params.error === 'access_denied' ? 'denied' : 'network');
    const { code } = params;
    if (!code || params.state !== state) return failed('state');

    try {
      await exchangeCode(code, verifier, redirect);
      const index = await sync();
      track('sign_in_completed', {
        scope: (await isLimited()) ? 'emails_send' : 'full_access',
        team_count: index.teams.length,
        new_team: index.teams.length > before,
      });
    } catch (e) {
      return failed(e instanceof SessionExpiredError ? 'expired' : 'network');
    }
    setExpired(false);
    setStatus('signedIn');
    return null;
  }, [sync]);

  const signOut = useCallback(async () => {
    // Stop this team's pushes first: deleting its webhook needs the token that revoke() throws away.
    const current = await teamId();
    if (current) await teardownTeamAlerts(current).catch(() => {});
    await revoke();
    const index = await sync();
    track('sign_out', { remaining_teams: index.teams.length });
    setExpired(false);
    if (!index.active) setStatus('signedOut');
  }, [sync]);

  const switchTeam = useCallback(
    async (next: string) => {
      await setActiveTeam(next);
      const index = await sync();
      track('team_switched', { team_count: index.teams.length });
    },
    [sync],
  );

  const value = useMemo(
    () => ({ status, expired, limited, teams, team, signIn, signOut, switchTeam }),
    [status, expired, limited, teams, team, signIn, signOut, switchTeam],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
