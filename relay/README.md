# re: · relay

Push relay for the [re:](../app) app. Receives Resend webhooks, applies each device's alert rules and sends
pushes through Expo Push. It never sees a Resend token and keeps no email content past processing.

## How it fits

1. The app registers a device: `POST /v1/devices` → `deviceId` + `deviceKey` (shown once).
2. Per Resend team, the app reserves a hook: `POST /v1/subscriptions` → `hookUrl`.
3. The app creates the Resend webhook with the user's own token, pointing at `hookUrl`, and sends back
   the webhook id and signing secret: `PUT /v1/subscriptions/:id/webhook`.
4. Resend posts events to `/hook/:hookId`. The handler verifies the Svix signature, stores the event,
   enqueues it and answers 200. A pg-boss worker applies the rules (event toggles, bounce rate over the
   last hour, do not disturb with VIP/threshold exceptions), groups nearby events and sends one push.

One subscription per device and team: a device cannot receive another's events by claiming a team id.

## API

All `/v1` calls except registration take `Authorization: Bearer <deviceId>.<deviceKey>`.

| Method | Path | |
|---|---|---|
| POST | `/v1/devices` | register (rate limited per IP) |
| PATCH | `/v1/devices/me` | locale, push token, push denied |
| DELETE | `/v1/devices/me` | erase everything for this device |
| POST | `/v1/devices/me/test` | send a test push |
| GET / POST | `/v1/subscriptions` | list / reserve a hook |
| PUT | `/v1/subscriptions/:id/webhook` | connect webhook id + signing secret |
| PATCH / DELETE | `/v1/subscriptions/:id` | prefs and label / remove |
| GET / POST | `/v1/entitlement`, `/v1/purchases/*`, `/v1/store/*` | legacy: always answer Pro, for builds from before re: went free |
| POST | `/hook/:hookId` | Resend webhook target |
| GET | `/health` | database + signature check (Coolify healthcheck) |

## Rules

Every device gets every rule: event toggles, bounce threshold, não perturbe, plantão (on-call), grouping
and notification actions. re: is free; there is no trial or purchase.

## Run

```bash
cp .env.example .env
npm run db:up
npm run dev
npm test                  # unit tests
npx tsx scripts/e2e.ts    # end to end, with EXPO_PUSH_URL=http://localhost:8790/--/api/v2/push
```

Deploy (official instance): Coolify at https://panel.oprimo.dev, project `re-relay`, one environment, base
directory `/relay`, watch paths `relay/**`. Every push to `main` that touches `relay/`
builds with Railpack (`npm run build`, `npm start`, port 8787) and deploys to https://relay.tryre.dev;
the new container only takes traffic once `/health` passes. There is no staging, so run the tests and
the local e2e before pushing. Variables live in Coolify: `DATABASE_URL` (internal URL of the `relay-db`
resource), `PUBLIC_URL`, `PORT`, optionally `EXPO_ACCESS_TOKEN` (see `.env.example`). `relay-db` is Postgres 18, backed up daily at 04:15 UTC to R2.
