-- A device is an app install. It authenticates with a random key; only the key's hash is stored.
create table devices (
  id uuid primary key default gen_random_uuid(),
  key_hash text not null,
  push_token text,
  platform text not null,
  locale text not null default 'en',
  push_denied boolean not null default false,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create unique index devices_push_token on devices (push_token) where push_token is not null;

-- One subscription per device and Resend team, each with its own webhook and hook URL. Teams are not
-- shared between devices: a device cannot receive another device's events by claiming a team id.
create table subscriptions (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references devices on delete cascade,
  team_ref text not null,
  label text,
  hook_id text not null unique,
  webhook_id text,
  signing_secret text,
  prefs jsonb not null default '{}',
  last_event_at timestamptz,
  last_threshold_at timestamptz,
  created_at timestamptz not null default now(),
  unique (device_id, team_ref)
);

-- Webhook deliveries. The payload is kept only until processed, then cleared.
create table events (
  id bigserial primary key,
  subscription_id uuid not null references subscriptions on delete cascade,
  svix_id text not null,
  type text not null,
  payload jsonb,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (subscription_id, svix_id)
);

-- Per-minute counts for the bounce rate rule. No addresses or content.
create table counters (
  subscription_id uuid not null references subscriptions on delete cascade,
  minute timestamptz not null,
  sent integer not null default 0,
  bounced integer not null default 0,
  primary key (subscription_id, minute)
);

-- Notifications waiting for the next push (grouped a few seconds, or held during do not disturb).
create table pending (
  id bigserial primary key,
  subscription_id uuid not null references subscriptions on delete cascade,
  kind text not null,
  data jsonb not null,
  bypass boolean not null default false,
  created_at timestamptz not null default now()
);

-- Daily numbers for the Alerts screen: events received and pushes delivered.
create table daily (
  subscription_id uuid not null references subscriptions on delete cascade,
  day date not null,
  received integer not null default 0,
  delivered integer not null default 0,
  primary key (subscription_id, day)
);

-- Expo push tickets, checked later for receipts (invalid tokens get cleared).
create table tickets (
  id text primary key,
  device_id uuid not null references devices on delete cascade,
  created_at timestamptz not null default now()
);
