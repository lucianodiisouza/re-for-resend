# re: · app

The mobile app: Expo SDK 58 (React Native + TypeScript), expo-router and TanStack Query, with native
widgets, a Live Activity and Siri/Shortcuts. iOS and Android, PT-BR and English, light and dark (dark by
default).

## Run

```bash
npm install
npx expo start
```

- Most screens run in Expo Go. Widgets, the Live Activity, Siri/Shortcuts, alternate icons and
  notification actions need a development build: `npx expo run:ios` / `npx expo run:android`, then
  `npx expo start --dev-client`.
- Every env var is optional: without them the app uses the official relay, site and OAuth client. Copy
  [`.env.example`](.env.example) to `.env.local` to change any of them.
- Android builds need a `google-services.json` for push (your own Firebase project's file, git-ignored).

Before a pull request:

```bash
npm run lint
npm run typecheck
```

## Test without a real account: the fake Resend

[`scripts/fake-resend`](scripts/fake-resend) is a local, dependency-free stand-in for the Resend API. Its
main team is far bigger than any real account we have (5,000 contacts, 2,000 emails, 32 domains, hundreds
of threads, automations, logs and webhook deliveries), next to small, empty and send-only teams. It copies
Resend's OAuth (rotating refresh tokens included), the 10 req/s limit and cursor pagination, and it counts
requests per action.

```bash
npm run fake-resend
```

```bash
EXPO_PUBLIC_API_BASE=http://localhost:8790 EXPO_PUBLIC_RELAY_URL=mock npx expo start --dev-client
```

`EXPO_PUBLIC_API_BASE` is only read in dev; release builds always call `api.resend.com`. Teams, settings
and how to count requests are in [its README](scripts/fake-resend/README.md) (in Portuguese).

## Layout

| Path | What it is |
|---|---|
| `src/app/` | Routes (expo-router). `(tabs)/` holds the 5 tabs (Overview, Emails, Inbox, Domains, More); every other screen (broadcasts, contacts, automations, webhooks, settings…) is a route beside it. |
| `src/api/` | `client.ts` (fetch with its own rate limit), `resend.ts` (Resend API), `inboxes.ts` (Inboxes, kept apart in case that API changes), `relay.ts` and its in-app stand-in `relay-mock.ts` |
| `src/auth/` | OAuth 2.1 + PKCE, tokens per team in the secure store, refresh serialized per grant |
| `src/features/` | Data hooks per area (TanStack Query) and the logic behind them |
| `src/components/` | Shared UI: lists, forms, the HTML field and email renderer, the lock screen, toasts, skeletons |
| `src/lib/` | Config, key-value storage (`expo-sqlite/kv-store`), query client and cache, analytics, formatting |
| `src/theme/` | Semantic light/dark tokens. UI code never uses a hex value. |
| `src/i18n/` | PT-BR and English in `locales.ts`, switched live with i18next |
| `targets/widget/` | iOS widgets and the Live Activity UI (SwiftUI, through `@bacons/apple-targets`) |
| `native/` | Swift in the app target: Siri/Shortcuts intents and the Live Activity module |
| `modules/re-android-widgets/` | Android widgets (Kotlin, Glance) as a local Expo module |
| `scripts/` | The fake Resend and the licenses generator (`npm run licenses`) |

`ios/` and `android/` are generated (Continuous Native Generation): change `app.config.ts`, a config plugin,
`targets/` or `modules/` instead.

## How it behaves

- **Rate limit.** Resend's 10 req/s is per team and shared with the user's production. The client caps
  itself at 4 req/s, backs off on `ratelimit-remaining` and `retry-after`, serves what the user is waiting
  on before background work, and gives back the slot of a cancelled request.
- **Cache first.** Queries are persisted per team for 24 h, so opening the app shows data at once.
  Infinite lists refresh only their first page, retries happen only on network errors and 5xx, and coming
  back to the foreground refreshes the cheap queries and the list on screen.
- **Tokens stay here.** The OAuth token only goes to `api.resend.com`. Widgets and the Live Activity read
  a summary the app writes to the App Group / SharedPreferences and never refresh the token. The relay gets
  a webhook id and signing secret, never a token.
- **Email HTML is untrusted** (`src/components/email-html.tsx`). It renders with no JavaScript, frames,
  forms or refresh redirects, under a CSP. Only an http(s) link the user taps leaves the view, in the
  in-app browser. Remote images, fonts and styles stay blocked, sent or received, until the user taps
  Load images or trusts that sender (remembered on the device only).
- **Face ID lock.** When it's on, the lock sits above modal sheets and the app switcher snapshot shows a
  plain cover. Push actions (Suppress, Reply) ask iOS to unlock first; on Android, which has no such
  option, they open the app behind the lock instead.

Analytics (PostHog) only runs when `EXPO_PUBLIC_POSTHOG_KEY` is set, sends no email data and can be turned
off in Settings › Privacy.
