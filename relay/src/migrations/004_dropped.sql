-- Webhook events acknowledged but not processed because the hook went over its per-minute limit.
alter table daily add column dropped integer not null default 0;
