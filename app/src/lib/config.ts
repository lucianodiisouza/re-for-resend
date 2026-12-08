import Constants from 'expo-constants';

// EXPO_PUBLIC_API_BASE points a dev build at the fake Resend in scripts/fake-resend (big generated account,
// request counter). Ignored outside dev, so a release build can never talk to anything but Resend.
export const API_BASE = (__DEV__ && process.env.EXPO_PUBLIC_API_BASE) || 'https://api.resend.com';

// Client ID Metadata Document served by web/ (tryre.dev): the URL is the client id, and Resend's consent screen
// shows tryre.dev and its logo. Grants from the old hand-registered client (f5ef884d-…) stop refreshing,
// so those devices sign in again once.
export const OAUTH_CLIENT_ID = process.env.EXPO_PUBLIC_OAUTH_CLIENT_ID ?? 'https://tryre.dev/oauth/client.json';
export const OAUTH_SCOPE = 'full_access';

// Resend rejects requests without a User-Agent (403, error 1010).
export const USER_AGENT = `re-app/${Constants.expoConfig?.version ?? '0.0.0'}`;

// Push relay (relay/ in this repository, on Coolify at relay.tryre.dev). Overridable per build with EXPO_PUBLIC_RELAY_URL, e.g. a relay
// running on this Mac at http://localhost:8787, which the iOS Simulator reaches.
export const RELAY_URL = process.env.EXPO_PUBLIC_RELAY_URL ?? 'https://relay.tryre.dev';

// Every address the relay has answered on. Webhooks created before the move to relay.tryre.dev keep
// the Railway address, and both still reach the same service.
// The old Railway host is gone: Alertas points a webhook still aimed at it to the current relay (features/alerts.ts).
export const RELAY_ORIGINS = [RELAY_URL, 'https://relay.tryre.dev'];
export const isRelayHook = (endpoint: string) => RELAY_ORIGINS.some((o) => endpoint.startsWith(`${o}/hook/`));

// Landing, privacy, terms and support (web/ in this repository). Overridable per build with EXPO_PUBLIC_WEB_URL.
export const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL ?? 'https://tryre.dev';

// Bugs, questions and help: GitHub issues on the open-source repo.
export const ISSUES_URL = 'https://github.com/lucianodiisouza/re-for-resend/issues/new/choose';

// Public board (fdbk.online) for ideas and votes, also embedded on tryre.dev.
export const FEEDBACK_URL = 'https://fdbk.online/oprimo/re-for-resend';

// Product analytics (src/lib/analytics.ts). Without a key nothing is sent; the official builds set it.
export const POSTHOG_KEY = process.env.EXPO_PUBLIC_POSTHOG_KEY ?? '';
export const POSTHOG_HOST = 'https://us.i.posthog.com';
