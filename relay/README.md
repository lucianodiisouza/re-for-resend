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
| POST | `/v1/entitlement/install` | register the install + teams, start or resume the 7-day trial |
| GET | `/v1/entitlement` | Pro status: `pro` / `trial` / `free` |
| POST | `/v1/purchases/apple` | verify a StoreKit 2 signed transaction (JWS) |
| POST | `/v1/purchases/google` | verify a Play purchase token |
| POST | `/v1/purchases/restore` | verify and link everything the store returned |
| POST | `/v1/store/apple/notifications` | App Store Server Notifications v2 (refunds) |
| POST | `/v1/store/google/rtdn` | Play real-time developer notifications via Pub/Sub push (ID token of the service account, or `?token=`) |
| POST | `/hook/:hookId` | Resend webhook target |
| GET | `/health` | database + signature + Apple root check (Railway healthcheck) |

The full contract (payloads, identification design and its limits) is in the app repo's HANDOFF.md,
section Arquitetura → "Relay: Pro, teste e regras".

## Pro and trial

- Install id: random UUID in the iOS Keychain, `ANDROID_ID` on Android; both survive reinstalling.
  Stored only as SHA-256, like Resend team ids. Trial = 7 days from the earliest start seen for the
  install or any of its teams. Purchases are linked to installs (Apple `appAccountToken` and Google
  `obfuscatedAccountId` carry the install id, so refunds map back).
- Free devices get event toggles and 15 s grouping; bounce threshold, não perturbe, plantão (on-call) and
  configurable grouping need Pro or the trial. Prefs are always stored.
- Apple JWS is verified offline against the pinned Apple Root CA - G3; with `APPLE_KEY_ID`,
  `APPLE_ISSUER_ID` and `APPLE_PRIVATE_KEY` set, the transaction is also re-read from the App Store
  Server API. Google needs `GOOGLE_SERVICE_ACCOUNT` (JSON, raw or base64). `npx tsx --env-file=.env
  scripts/store-check.ts` checks that both authenticate.

## Run

```bash
cp .env.example .env
npm run db:up
npm run dev
npm test                  # unit tests
npx tsx scripts/e2e.ts    # end to end, with EXPO_PUSH_URL=http://localhost:8790/--/api/v2/push
```

Deploy: Railway, configured as code in `.railway/railway.ts` (variables stay in Railway). Two
environments: `staging` deploys the `staging` branch (https://relay-staging-9d07.up.railway.app),
`production` deploys `main` (https://relay.tryre.dev). Push to `staging`, check `/health` and the e2e
(`RELAY=https://relay-staging-9d07.up.railway.app`), then fast-forward `main`. After editing
`.railway/railway.ts`: `railway config plan --environment <env>` then `railway config apply`.
Variables: `DATABASE_URL` (reference the Postgres service), `PUBLIC_URL`, optionally
`EXPO_ACCESS_TOKEN`, the store keys and `GOOGLE_RTDN_TOKEN` (see `.env.example`).
