# Contributing to re:

Thanks for helping. This file covers how to run each part, what a pull request needs, and the few rules
that keep the app consistent.

## Before you start

- For anything bigger than a small fix, open an issue (or a post on
  https://fdbk.online/oprimo/re-for-resend) first, so we agree on the shape before you write it.
- Security problems go to [SECURITY.md](SECURITY.md), not to an issue.

## Running locally

Each folder is its own npm project. Node 24 is what CI and EAS use.

### app/

```bash
cd app
npm install
npx expo start
```

- Copy `.env.example` to `.env.local` to point at your own relay or site. Everything is optional.
- Widgets, Live Activity, Siri/Shortcuts and notification actions need a development build
  (`npx expo run:ios` / `npx expo run:android`), not Expo Go.
- Android builds need a `google-services.json` (for push). Use your own Firebase project's file at
  `app/google-services.json`; it's git-ignored.
- `ios/` and `android/` are generated (Continuous Native Generation). Don't edit them: change
  `app.config.ts`, a config plugin, `targets/` (iOS extensions) or `modules/` (Android widgets).
- Install Expo packages with `npx expo install <pkg>` so versions match the SDK.

To test without a real Resend account, or against a much bigger one than you have, run the fake Resend
in one terminal and point a dev build at it in another:

```bash
npm run fake-resend
```

```bash
EXPO_PUBLIC_API_BASE=http://localhost:8790 EXPO_PUBLIC_RELAY_URL=mock npx expo start --dev-client
```

It has large, small, empty and send-only teams, copies Resend's OAuth and rate limit, and counts the
requests each action costs (see `app/scripts/fake-resend/README.md`). If a change adds requests to a
common path (opening the app, pulling a list, typing in a search), say how many in the PR.

Before a PR:

```bash
npm run lint
npm run typecheck
```

### relay/

```bash
cd relay
cp .env.example .env
npm install
npm run db:up      # Postgres in Docker
npm run dev
npm test
```

`npx tsx scripts/e2e.ts` runs the end-to-end flow against a local relay (see `relay/README.md`).
Database changes go in a new numbered file in `src/migrations/`; never edit one that has shipped.

### web/

```bash
cd web
npm start          # http://localhost:3000
```

If you change a page title, run `npm run og` (needs Chrome) and commit the regenerated images.

## Rules of the house

- **Two languages, always.** Every user-facing string exists in PT-BR and English
  (`app/src/i18n/locales.ts`, `web/src/content.mjs`, `web/src/docs.mjs`). Portuguese runs up to ~30%
  longer: no fixed widths on labels, buttons or chips.
- **Tokens, not colors.** UI code uses the semantic theme tokens (`app/src/theme/`), never a hex value.
  Light and dark share one layout.
- **Accent rule.** The lime accent only sits on a dark surface.
- **Voice.** Direct, technical, calm. Say what happened, how much and what to do. No emoji, no
  exclamation marks.
- **Be gentle with the user's Resend quota.** The app shares the team's rate limit (10 req/s by
  default) with the user's production. Cache, don't poll, and respect `retry-after`.
- **Tokens stay on the phone.** Extensions and the relay never get the OAuth token. Don't add code that
  sends it anywhere other than `api.resend.com`.
- **No email content on the relay** beyond what a push needs while it's being processed.
- **Email HTML is untrusted.** Render it through `app/src/components/email-html.tsx` (no JavaScript, remote
  content blocked until the user allows it, links filtered), never in a WebView of your own.

## Commits

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org):

```
<type>(<scope>): <what changed, lowercase unless it starts with a name, no period>
```

- **Types:** `feat`, `fix`, `docs`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `style`,
  `revert`. Add `!` after the scope for a breaking change (`refactor(relay)!: …`), for example a relay
  API change that older app builds can't handle.
- **Scopes:** `app`, `relay`, `web`, plus `ci` and `deps`. Leave the scope out when a change spans the
  whole repository.
- Header up to 100 characters. The body is free: explain why, not what the diff already shows.
- Write commit messages and PR titles in English, in the imperative ("add", "fix", not "added").

Examples:

```
feat(app): filter bounces by domain
fix(relay): honor retry-after from Expo Push
docs(web): self-host page with docker-compose
```

CI checks every commit in a pull request and the PR title (used as the commit message when squashing)
with commitlint (`commitlint.config.mjs`). To check locally before pushing:

```bash
npm install        # at the repository root, once
npx commitlint --from origin/main
```

## Pull requests

- One topic per PR, with a description of what changed and how you tested it. Screenshots for UI
  changes, in light and dark.
- CI runs lint and typecheck for `app/`, tests for `relay/` and the build for `web/`. Keep it green.
- By submitting a PR you agree that your contribution is licensed under the Apache License 2.0, as the
  rest of the project.

## Shipping your own build

The code is open; the name and icons aren't (see [TRADEMARK.md](TRADEMARK.md)). To publish a fork:

- Set `APP_NAME`, `APP_BUNDLE_ID`, `APP_SCHEME`, `APPLE_TEAM_ID`, `EAS_PROJECT_ID` and `EAS_OWNER`
  (read by `app/app.config.ts`) and replace the icons in `app/assets/images/`.
- Host your own OAuth client metadata document and set `EXPO_PUBLIC_OAUTH_CLIENT_ID`.
- Run your own relay and set `EXPO_PUBLIC_RELAY_URL`, and your own site for `EXPO_PUBLIC_WEB_URL`.

Full guide: https://tryre.dev/docs/self-host
