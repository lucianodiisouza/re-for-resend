# re-relay

Push relay for [re:](../re-app). Receives Resend webhooks, applies each device's alert rules and sends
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
| POST | `/hook/:hookId` | Resend webhook target |
| GET | `/health` | database + signature check (Railway healthcheck) |

## Run

```bash
cp .env.example .env
npm run db:up
npm run dev
npm test                  # unit tests
npx tsx scripts/e2e.ts    # end to end, with EXPO_PUSH_URL=http://localhost:8790/--/api/v2/push
```

Deploy: Railway service from this repo (`railway.json`) plus a Postgres database; set `DATABASE_URL`
(reference the Postgres service), `PUBLIC_URL` and optionally `EXPO_ACCESS_TOKEN`.
