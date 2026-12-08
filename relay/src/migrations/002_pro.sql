-- re: Pro: a 7-day trial and lifetime purchases, tied to installs and Resend teams. Only SHA-256 hashes of
-- the app's install id and of team ids are stored. These rows outlive "apagar meus dados" (devices
-- delete) on purpose: they hold no personal data, and deleting them would hand out a fresh trial.

-- An install is the app on one phone, identified by an id that survives reinstalling (Keychain on iOS,
-- ANDROID_ID on Android). Relay devices (registrations) come and go; installs stay.
create table installs (
  install_hash text primary key,
  trial_started_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- First time a team was seen anywhere: a new phone on the same team inherits the team's trial clock.
create table team_trials (
  team_hash text primary key,
  trial_started_at timestamptz not null
);

create table install_teams (
  install_hash text not null references installs on delete cascade,
  team_hash text not null,
  primary key (install_hash, team_hash)
);

alter table devices add column install_hash text references installs on delete set null;
create index devices_install on devices (install_hash);

-- One row per store purchase. store_id: Apple originalTransactionId, Google purchaseToken.
-- account_hash: hash of Apple appAccountToken / Google obfuscatedAccountId (the app sets both to its
-- install id), so store notifications can be traced to an install.
create table purchases (
  id bigserial primary key,
  platform text not null check (platform in ('apple', 'google')),
  store_id text not null,
  order_id text,
  product_id text not null,
  environment text not null,
  account_hash text,
  purchased_at timestamptz not null,
  revoked_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (platform, store_id)
);

-- Pro is granted per install. A restore on a new phone (same Apple ID / Google account) adds a link.
create table purchase_installs (
  purchase_id bigint not null references purchases on delete cascade,
  install_hash text not null references installs on delete cascade,
  linked_at timestamptz not null default now(),
  primary key (purchase_id, install_hash)
);

-- Teams the install had when the purchase was linked: support and abuse review, not entitlement.
create table purchase_teams (
  purchase_id bigint not null references purchases on delete cascade,
  team_hash text not null,
  primary key (purchase_id, team_hash)
);
