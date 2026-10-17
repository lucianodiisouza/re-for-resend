import Constants from 'expo-constants';

export const API_BASE = 'https://api.resend.com';

// Dev client registered by hand via POST /oauth/register (public client, PKCE only).
// Swap for the CIMD URL (https://<domain>/oauth/client.json) once the domain is decided.
export const OAUTH_CLIENT_ID = 'f5ef884d-c133-4adf-ad06-93f4731c33b7';
export const OAUTH_SCOPE = 'full_access';

// Resend rejects requests without a User-Agent (403, error 1010).
export const USER_AGENT = `re-app/${Constants.expoConfig?.version ?? '0.0.0'}`;
