# re: for Resend

A mobile app to manage your [Resend](https://resend.com) account: metrics, sent and received emails,
inboxes, domains, broadcasts, templates, contacts, automations, webhooks and real-time push alerts. Anything
the Resend API can do has a place in the app. iOS and Android, PT-BR and English, free and open source.

Site and docs: https://tryre.dev

> re: is an independent project. It is not made by, affiliated with or endorsed by Resend.

## Try the beta

The store listings aren't live yet. Until then:

- **iPhone and iPad:** install [TestFlight](https://apps.apple.com/app/testflight/id899247664), then open
  https://testflight.apple.com/join/PFABCp8g on the device. No invite needed.
- **Android:** fill in [this form](https://forms.gle/ghxuxkSR8gobSRS67) with the Google account email on
  your phone. You'll get an invite to the Google Play closed test.

## What's here

| Folder | What it is | Stack | Runs on |
|---|---|---|---|
| [`app/`](app) | The mobile app | Expo (React Native + TypeScript), expo-router, TanStack Query, Swift widgets, Kotlin/Glance widgets | App Store, Google Play |
| [`relay/`](relay) | Push relay: receives Resend webhooks, applies alert rules, sends pushes through Expo Push | Node + TypeScript, Hono, Postgres, pg-boss | Coolify (`relay.tryre.dev`) |
| [`web/`](web) | Landing, docs, privacy, terms, support and the OAuth client metadata document | Static site, no dependencies | Vercel (`tryre.dev`) |

Each folder is its own npm project with its own lockfile. There are no workspaces: run `npm install`
inside the folder you're working on. The `package.json` at the root only holds the commit message check
(commitlint).

## How it fits together

- **Sign in:** OAuth 2.1 with PKCE against Resend ("Sign in with Resend"). The `client_id` is the URL of
  a Client ID Metadata Document served by `web/` (`https://tryre.dev/oauth/client.json`). Tokens stay in
  the device's secure store.
- **API calls:** straight from the phone to `api.resend.com` with the user's own token. There is no
  proxy. The app keeps its own rate limit so it never eats into the user's production quota.
- **Push:** Resend has no push of its own. The app creates a Resend webhook pointing at the relay and
  hands the relay the webhook id and signing secret, a SHA-256 of the team id, the team's display name
  and the alert preferences. The relay never sees an OAuth token; of each alert event it keeps only what
  the push shows (recipient, sender, subject, ids) and only until the push goes out.
- **Widgets, Live Activity, Siri:** native extensions read a summary the app writes to a shared App
  Group / SharedPreferences. They never call the API or refresh the token.
- **Email content:** rendered in a locked-down view (no JavaScript, remote images blocked until you allow
  them). An optional Face ID lock covers the app, the app switcher and push actions.

## Quick start

```bash
cd app && npm install && npx expo start
```

The app talks to the official relay and site by default. To run the relay too:

```bash
cd relay && cp .env.example .env && npm install && npm run db:up && npm run dev
```

Then set `EXPO_PUBLIC_RELAY_URL=http://localhost:8787` in `app/.env.local`. No Resend account to test
with, or not a big one? `npm run fake-resend` in `app/` runs a local fake of the API with a large generated
account (see [app/README.md](app/README.md#test-without-a-real-account-the-fake-resend)). See
[CONTRIBUTING.md](CONTRIBUTING.md) for the details, and https://tryre.dev/docs/self-host to run your
own relay, build or OAuth client.

## Contributing

Bugs, questions and help: [GitHub issues](https://github.com/lucianodiisouza/re-for-resend/issues/new/choose).
Ideas and votes: https://fdbk.online/oprimo/re-for-resend. Pull requests welcome: read
[CONTRIBUTING.md](CONTRIBUTING.md) first. Security issues: [SECURITY.md](SECURITY.md), never a public issue.
To reach the maintainer directly: apps@oprimo.dev.

## License

[Apache-2.0](LICENSE). The re: name, wordmark and icons are not part of the license: see
[TRADEMARK.md](TRADEMARK.md).
