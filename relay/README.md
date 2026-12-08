# re: · relay

Push relay for the [re:](../app) app. Receives Resend webhooks, applies each device's alert rules and sends
pushes through Expo Push. It never sees a Resend token and keeps no email content past processing.

## How it fits

1. The app registers a device: `POST /v1/devices` → `deviceId` + `deviceKey` (shown once).
2. Per Resend team, the app reserves a hook: `POST /v1/subscriptions` → `hookUrl`. The team is sent as
   `teamRef` = SHA-256(team_id) in hex; a raw id from an older build is hashed on arrival.
3. The app creates the Resend webhook with the user's own token, pointing at `hookUrl`, and sends back
   the webhook id and signing secret: `PUT /v1/subscriptions/:id/webhook`.
4. Resend posts events to `/hook/:hookId`. The handler verifies the Svix signature, stores the fields a
   push needs (recipient, sender, subject, ids, domain name and status, a bounce's type/subType but
   never its message or diagnostic), enqueues it and answers 200. `email.sent`, most of the traffic, is
   only counted in memory for the bounce rate and written in bulk every 5 s, never stored. A pg-boss
   worker applies the rules (event toggles, recipient domains muted for a while, bounce rate over the
   last hour, do not disturb with VIP/threshold exceptions), groups nearby events and sends one push.
   Bounce/complaint pushes carry `emailIds` and, when Resend sent a class, `reasons` alongside them.

One subscription per device and team: a device cannot receive another's events by claiming a team id.

## API

All `/v1` calls except registration take `Authorization: Bearer <deviceId>.<deviceKey>`.

| Method | Path | |
|---|---|---|
| POST | `/v1/devices` | register (limited per IP) |
| PATCH | `/v1/devices/me` | locale, push token, push denied |
| DELETE | `/v1/devices/me` | erase everything for this device |
| POST | `/v1/devices/me/test` | send a test push |
| GET / POST | `/v1/subscriptions` | list / reserve a hook (quotas below) |
| PUT | `/v1/subscriptions/:id/webhook` | connect webhook id + signing secret |
| PATCH / DELETE | `/v1/subscriptions/:id` | prefs and label / remove |
| GET / POST | `/v1/entitlement`, `/v1/purchases/*`, `/v1/store/*` | legacy: always answer Pro, for builds from before re: went free |
| POST | `/hook/:hookId` | Resend webhook target |
| GET | `/health` | database + signature check (Coolify healthcheck) |

## Rules

Every device gets every rule: event toggles, bounce threshold, não perturbe, plantão (on-call), grouping
and notification actions. re: is free; there is no trial or purchase.

## Limits

The official relay is open to anyone running the app, so every entry point has a limit. All are set by
env (defaults below, `0` turns one off) and kept in memory, which is enough for the single process the
relay runs as.

| What | Env | Default | Past it |
|---|---|---|---|
| Registrations per client IP | `LIMIT_REGISTER_PER_MIN` | 10/min | `429 rate_limited` + `Retry-After` |
| Authenticated `/v1` requests per device | `LIMIT_DEVICE_PER_MIN` | 120/min | `429 rate_limited` + `Retry-After` |
| Signed events per hook (not counting `email.sent`) | `LIMIT_HOOK_EVENTS_PER_MIN` | 600/min | `202 { ok, dropped: true }`, nothing queued |
| Teams (subscriptions) per device | `MAX_SUBSCRIPTIONS_PER_DEVICE` | 10 | `409 too_many_subscriptions` |
| Devices per team | `MAX_DEVICES_PER_TEAM` | 20 | `409 too_many_devices_for_team` |

- The client IP is read `TRUSTED_PROXY_HOPS` entries from the right of `X-Forwarded-For` (default 1, for
  Coolify's Traefik), so a client cannot dodge the limit by sending its own header. With nothing in front
  of the relay, set it to 0.
- The device limit applies after the key checks out, and the hook limit counts only correctly signed
  events, so nobody can spend another device's or team's budget.
- Over the hook limit the relay still answers 2xx, or Resend would retry the same flood for days. The
  event is not stored or queued; an `email.bounced` still counts toward the bounce rate, and the event
  shows up as `today.dropped` on the subscription. `email.sent` never uses up the budget: it costs no
  write of its own, so a large broadcast cannot crowd out the bounces that follow it.
- A hook's signing secret is kept in memory for `HOOK_CACHE_SECONDS` (default 30, `0` turns it off), so
  a webhook needs no query before its signature is checked. Changing the secret or removing the
  subscription drops it at once.
- Quotas are 409 with `{ error, limit }` and only apply when adding a new team; updating one always works.
  Devices not seen for `DEVICE_ACTIVE_DAYS` (default 60) do not count toward a team's 20.

## Self-host

Anyone can run their own relay and build the app against it. The relay needs Node 22+ (or Docker),
Postgres 15+ and a public HTTPS address that Resend can reach.

1. `cp .env.example .env` and set at least `PUBLIC_URL` (e.g. `https://relay.example.com`, no trailing
   slash: hook URLs are built from it). Optional: `EXPO_ACCESS_TOKEN` if your Expo project has push
   security on, and any of the limits above.
2. Start it:
   - Docker: `docker compose --profile relay up -d` runs Postgres and the relay (on `:8787`, migrations
     run on start). Put a reverse proxy with TLS in front (Caddy, Traefik, nginx) and keep
     `TRUSTED_PROXY_HOPS=1`; without one, set it to 0.
   - Without Docker: point `DATABASE_URL` at your Postgres, then `npm ci && npm run build && npm start`.
3. Check `GET /health` answers `{"ok":true}`. Use it as the platform healthcheck.
4. Build the app against it: in `app/.env` (or `eas env:create` for EAS builds) set
   `EXPO_PUBLIC_RELAY_URL=https://relay.example.com`. It is inlined at build time, so restart Metro or
   rebuild after changing it. `EXPO_PUBLIC_RELAY_URL=mock` runs an in-app stand-in with no relay at all.

| Env | Required | |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection string |
| `PUBLIC_URL` | yes | public base URL; hook URLs handed to Resend start with it |
| `PORT` | no | default 8787 |
| `EXPO_ACCESS_TOKEN` | no | Expo push security token |
| `EXPO_PUSH_URL` | no | Expo push API; tests point it at a mock |
| `TRUSTED_PROXY_HOPS`, `LIMIT_*`, `MAX_*`, `DEVICE_ACTIVE_DAYS`, `HOOK_CACHE_SECONDS` | no | see Limits |
| `DEVICE_RETENTION_DAYS` | no | Devices not seen for this many days are deleted with their subscriptions. Default 180. |

Pushes go through Expo Push, which delivers with the APNs/FCM credentials of the Expo project each push
token belongs to. The relay itself is project-agnostic; a fork with its own bundle id sets up its own Expo
project and keys, and if that project has push security on, `EXPO_ACCESS_TOKEN` must come from it.

## Run

```bash
cp .env.example .env
npm run db:up
npm run dev
npm test                  # unit tests
npx tsx scripts/e2e.ts    # end to end, with EXPO_PUSH_URL=http://localhost:8790/--/api/v2/push
npx tsx --env-file=.env scripts/load.ts   # webhook load test; start the relay with the limits at 0 (see the script)
```

On a laptop (12 cores, Postgres in Docker), with 200 teams and 95% `email.sent`, the relay took ~14,800
webhooks/s at p99 12 ms, and the worker handles ~1,100 queued events/s (bounces, received emails).

Deploying: any platform that builds with `npm run build`, starts with `npm start` and uses `GET /health`
as its healthcheck works (see Self-host). Run the tests and the e2e locally before you deploy.
