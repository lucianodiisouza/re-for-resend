import { z } from 'zod';

// A limit of 0 turns that limit off.
const count = (def: number) => z.coerce.number().int().min(0).default(def);

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PUBLIC_URL: z.url(),
  PORT: z.coerce.number().default(8787),
  EXPO_ACCESS_TOKEN: z.string().optional(),
  EXPO_PUSH_URL: z.url().default('https://exp.host/--/api/v2/push'),

  // Proxies in front of the relay that append to X-Forwarded-For (Coolify's Traefik: 1). 0 = use the
  // socket address and ignore the header.
  TRUSTED_PROXY_HOPS: count(1),
  // Device registrations per client IP per minute.
  LIMIT_REGISTER_PER_MIN: count(10),
  // Authenticated /v1 requests per device per minute.
  LIMIT_DEVICE_PER_MIN: count(120),
  // Signed webhook events per hook per minute. Past it the event is acknowledged (2xx) but not queued.
  LIMIT_HOOK_EVENTS_PER_MIN: count(600),
  // How long a hook's signing secret is kept in memory, so a webhook needs no query first. 0 = off.
  HOOK_CACHE_SECONDS: count(30),
  // Subscriptions (Resend teams) per device.
  MAX_SUBSCRIPTIONS_PER_DEVICE: count(10),
  // Devices subscribed to one team. Devices not seen for DEVICE_ACTIVE_DAYS do not count.
  MAX_DEVICES_PER_TEAM: count(20),
  DEVICE_ACTIVE_DAYS: z.coerce.number().int().min(1).default(60),
  // Devices not seen for this long are deleted with everything they own (daily cleanup).
  DEVICE_RETENTION_DAYS: z.coerce.number().int().min(1).default(180),
});

export const env = schema.parse(process.env);
