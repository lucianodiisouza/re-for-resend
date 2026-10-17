import { useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { API_BASE, OAUTH_CLIENT_ID, OAUTH_SCOPE } from '@/lib/config';
import { readQuery, toQuery } from '@/lib/qs';
import { createPkce } from './pkce';
import { exchangeCode, hasSession, isLimited, revoke, SessionExpiredError, setOnExpired } from './tokens';

WebBrowser.maybeCompleteAuthSession();

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn';
export type SignInError = 'cancelled' | 'denied' | 'state' | 'network' | 'expired';

type AuthValue = {
  status: AuthStatus;
  expired: boolean; // the last session ended on its own (refresh failed), not by signing out
  limited: boolean; // signed in with "Sending access" (emails:send) instead of full access
  signIn: () => Promise<SignInError | null>;
  signOut: () => Promise<void>;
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

  useEffect(() => {
    (async () => {
      const yes = await hasSession();
      if (yes) setLimited(await isLimited());
      setStatus(yes ? 'signedIn' : 'signedOut');
    })();
    setOnExpired(() => {
      queryClient.clear();
      setExpired(true);
      setStatus('signedOut');
    });
  }, [queryClient]);

  const signIn = useCallback(async (): Promise<SignInError | null> => {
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
    if (result.type !== 'success') return 'cancelled';

    const params = readQuery(result.url);
    if (params.error) return params.error === 'access_denied' ? 'denied' : 'network';
    const { code } = params;
    if (!code || params.state !== state) return 'state';

    try {
      await exchangeCode(code, verifier, redirect);
      setLimited(await isLimited());
    } catch (e) {
      return e instanceof SessionExpiredError ? 'expired' : 'network';
    }
    setExpired(false);
    setStatus('signedIn');
    return null;
  }, []);

  const signOut = useCallback(async () => {
    await revoke();
    queryClient.clear();
    setExpired(false);
    setLimited(false);
    setStatus('signedOut');
  }, [queryClient]);

  const value = useMemo(
    () => ({ status, expired, limited, signIn, signOut }),
    [status, expired, limited, signIn, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
