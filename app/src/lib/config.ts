import Constants from 'expo-constants';

export const API_BASE = 'https://api.resend.com';

// Dev client registered by hand via POST /oauth/register (public client, PKCE only).
// Swap for the CIMD URL (https://<domain>/oauth/client.json) once the domain is decided.
export const OAUTH_CLIENT_ID = 'f5ef884d-c133-4adf-ad06-93f4731c33b7';
export const OAUTH_SCOPE = 'full_access';

// Resend rejects requests without a User-Agent (403, error 1010).
export const USER_AGENT = `re-app/${Constants.expoConfig?.version ?? '0.0.0'}`;

// Push relay (repo re-relay, on Railway). Overridable per build with EXPO_PUBLIC_RELAY_URL, e.g. a relay
// running on this Mac at http://localhost:8787, which the iOS Simulator reaches. Swap for the custom
// domain once it is decided.
export const RELAY_URL = process.env.EXPO_PUBLIC_RELAY_URL ?? 'https://relay-production-f37f.up.railway.app';

// Landing, privacy, terms and support (repo re-web). The domain is still open (tryre.dev or getre.dev);
// override per build with EXPO_PUBLIC_WEB_URL once it is live.
export const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL ?? 'https://re.oprimo.dev';
