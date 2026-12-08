import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Crypto from 'expo-crypto';
import PostHog from 'posthog-react-native';
import { Platform } from 'react-native';

import { POSTHOG_HOST, POSTHOG_KEY } from '@/lib/config';
import { prefs } from '@/lib/storage';

// Product analytics, sent to PostHog. Off unless the build sets EXPO_PUBLIC_POSTHOG_KEY, so forks send
// nothing anywhere. Never sent: email content, subjects, addresses, domain names, Resend ids or tokens. Screens are
// tracked by route template ("/email/[id]"), API errors by path template ("/emails/:id"), and the team
// only as a truncated SHA-256 of its id. Off switch in Ajustes > Privacidade (`analytics.off`).

export type Props = Record<string, string | number | boolean | null | undefined>;

const OFF_KEY = 'analytics.off';
let enabled = prefs.get(OFF_KEY) !== '1';
const listeners = new Set<() => void>();

export const posthog = POSTHOG_KEY
  ? new PostHog(POSTHOG_KEY, {
      host: POSTHOG_HOST,
      captureAppLifecycleEvents: true, // Application Installed / Updated / Opened / Backgrounded
      enableSessionReplay: false, // screens show email content: never recorded
      personProfiles: 'identified_only', // the app never identifies anyone
      defaultOptIn: enabled,
    })
  : null;

// Short string values, no booleans, nulls dropped.
function clean(props?: Props) {
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null) continue;
    out[k] = typeof v === 'boolean' ? String(v) : typeof v === 'string' ? v.slice(0, 100) : v;
  }
  return out;
}

// The screen an event happened on, by route template; set by screen().
let current: string | null = null;

// Values chosen from a list are enums ("delivered", "7d"), record ids or the user's own names (a sending
// domain, an address). Only enums go out as they are: ids, addresses and anything with a dot are masked.
export const safeValue = (v: string) =>
  /^[0-9a-f-]{16,}$/i.test(v) || v.includes('@') || v.includes('.') ? ':id' : v.slice(0, 40);

export function track(event: string, props?: Props) {
  if (!enabled) return;
  const p = clean({ screen: current, ...props });
  posthog?.capture(event, p);
}

export function screen(name: string, props?: Props) {
  const from = current;
  current = name;
  if (!enabled) return;
  const p = clean({ from, ...props });
  posthog?.screen(name, p);
}

// Super properties: attached to every later event .
export function setContext(props: Props) {
  const p = clean(props);
  posthog?.register(p);
}

export async function teamHash(teamId: string) {
  const hex = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `re:${teamId}`);
  return hex.slice(0, 16);
}

// Resend ids are UUIDs; anything id-like in a path becomes ":id" so no record is identifiable.
export function pathTemplate(path: string) {
  return path
    .split('?')[0]
    .split('/')
    .map((s) => (/^[0-9a-f-]{16,}$/i.test(s) || /\d/.test(s) || s.includes('@') || s.includes('.') ? ':id' : s))
    .join('/');
}

export const analyticsStore = {
  get: () => enabled,
  subscribe: (fn: () => void) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

export function setAnalyticsEnabled(on: boolean) {
  if (on === enabled) return;
  if (!on) track('analytics_opted_out'); // the last event before the switch goes off
  enabled = on;
  prefs.set(OFF_KEY, on ? '0' : '1');
  if (on) posthog?.optIn();
  else posthog?.optOut();
  if (on) track('analytics_opted_in');
  listeners.forEach((fn) => fn());
}

export function initAnalytics() {
  setContext({
    app_version: Constants.expoConfig?.version ?? null,
    env: __DEV__ ? 'dev' : 'prod',
    runtime: Constants.executionEnvironment === ExecutionEnvironment.StoreClient ? 'expo_go' : 'native',
    os: Platform.OS,
  });
}

// `meta` on every mutation: the event logged when it succeeds, and props derived from its variables.
declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: { event: string; props?: (vars: never) => Props };
  }
}
