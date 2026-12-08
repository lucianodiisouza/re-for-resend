import { Hono } from 'hono';
import { z } from 'zod';

import { newHookId, requireDevice, type Env } from '../auth.ts';
import { sql } from '../db.ts';
import { env } from '../env.ts';
import { hookCache } from '../hook-cache.ts';
import { checkQuota } from '../limits.ts';
import { toTeamRef } from '../payload.ts';
import { cleanPrefs, prefsSchema, readPrefs, WEBHOOK_EVENTS } from '../prefs.ts';

const quotas = { maxSubscriptionsPerDevice: env.MAX_SUBSCRIPTIONS_PER_DEVICE, maxDevicesPerTeam: env.MAX_DEVICES_PER_TEAM };

export const subscriptions = new Hono<Env>();
subscriptions.use('*', requireDevice);

type Row = {
  id: string;
  team_ref: string;
  label: string | null;
  hook_id: string;
  webhook_id: string | null;
  signing_secret: string | null;
  prefs: unknown;
  last_event_at: Date | null;
  received: number;
  delivered: number;
  dropped: number;
};

// rulesActive is always true now that every rule is free; kept for builds that still read it.
const view = (r: Row) => ({
  id: r.id,
  teamRef: r.team_ref,
  label: r.label,
  hookUrl: `${env.PUBLIC_URL}/hook/${r.hook_id}`,
  webhookId: r.webhook_id,
  connected: !!r.signing_secret,
  prefs: readPrefs(r.prefs),
  rulesActive: true,
  lastEventAt: r.last_event_at,
  today: { received: r.received, delivered: r.delivered, dropped: r.dropped },
  events: WEBHOOK_EVENTS,
});

const select = (deviceId: string) => sql<Row[]>`
  select s.id, s.team_ref, s.label, s.hook_id, s.webhook_id, s.signing_secret, s.prefs, s.last_event_at,
         coalesce(d.received, 0)::int as received, coalesce(d.delivered, 0)::int as delivered,
         coalesce(d.dropped, 0)::int as dropped
  from subscriptions s
  left join daily d on d.subscription_id = s.id and d.day = current_date
  where s.device_id = ${deviceId}
  order by s.created_at`;

subscriptions.get('/', async (c) => {
  const id = c.get('device').id;
  return c.json((await select(id)).map(view));
});

// Step 1: reserve a hook URL. The app then creates the Resend webhook with the user's own token
// (the relay never sees it) and comes back with the webhook id and signing secret (step 2).
subscriptions.post('/', async (c) => {
  const body = z
    .object({ teamRef: z.string().min(1).max(100), label: z.string().max(100).nullable().optional(), prefs: prefsSchema.optional() })
    .parse(await c.req.json());
  body.teamRef = toTeamRef(body.teamRef);
  const deviceId = c.get('device').id;
  const denied = await sql.begin(async (tx) => {
    // Serialize reservations per device and per team so two at once cannot both slip under a quota.
    // Same order everywhere (device, then team), so they cannot deadlock.
    await tx`select pg_advisory_xact_lock(hashtextextended(${'device:' + deviceId}, 0))`;
    await tx`select pg_advisory_xact_lock(hashtextextended(${'team:' + body.teamRef}, 0))`;
    const [s] = await tx<{ already: boolean; device_subs: number; team_devices: number }[]>`
      select
        exists (select 1 from subscriptions where device_id = ${deviceId} and team_ref = ${body.teamRef}) as already,
        (select count(*)::int from subscriptions where device_id = ${deviceId}) as device_subs,
        (select count(distinct s.device_id)::int from subscriptions s join devices d on d.id = s.device_id
          where s.team_ref = ${body.teamRef} and s.device_id <> ${deviceId}
            and d.last_seen > now() - make_interval(days => ${env.DEVICE_ACTIVE_DAYS})) as team_devices`;
    const err = checkQuota(quotas, { exists: s!.already, deviceSubs: s!.device_subs, teamDevices: s!.team_devices });
    if (err) return err;
    await tx`
      insert into subscriptions (device_id, team_ref, label, hook_id, prefs)
      values (${deviceId}, ${body.teamRef}, ${body.label ?? null}, ${newHookId()}, ${tx.json(cleanPrefs(body.prefs ?? {}) as never)})
      on conflict (device_id, team_ref) do update set label = excluded.label`;
    return null;
  });
  if (denied) return c.json({ error: denied.error, limit: denied.limit }, denied.status);
  const row = (await select(deviceId)).find((r) => r.team_ref === body.teamRef)!;
  return c.json(view(row), 201);
});

subscriptions.put('/:id/webhook', async (c) => {
  const body = z
    .object({ webhookId: z.string().min(1).max(100), signingSecret: z.string().regex(/^whsec_[A-Za-z0-9+/=]+$/) })
    .parse(await c.req.json());
  const r = await sql<{ hook_id: string }[]>`
    update subscriptions set webhook_id = ${body.webhookId}, signing_secret = ${body.signingSecret}
    where id = ${c.req.param('id')} and device_id = ${c.get('device').id} returning hook_id`;
  for (const row of r) hookCache.delete(row.hook_id); // a new secret applies to the next delivery
  return r.count ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404);
});

subscriptions.patch('/:id', async (c) => {
  const body = z
    .object({ prefs: prefsSchema.optional(), label: z.string().max(100).nullable().optional() })
    .parse(await c.req.json());
  const id = c.req.param('id');
  const deviceId = c.get('device').id;
  if (body.prefs) await sql`update subscriptions set prefs = ${sql.json(cleanPrefs(body.prefs) as never)} where id = ${id} and device_id = ${deviceId}`;
  if (body.label !== undefined) await sql`update subscriptions set label = ${body.label} where id = ${id} and device_id = ${deviceId}`;
  const row = (await select(deviceId)).find((r) => r.id === id);
  return row ? c.json(view(row)) : c.json({ error: 'not_found' }, 404);
});

// The app removes the Resend webhook itself (it has the token); here only the relay side goes.
subscriptions.delete('/:id', async (c) => {
  const r = await sql<{ hook_id: string }[]>`
    delete from subscriptions where id = ${c.req.param('id')} and device_id = ${c.get('device').id} returning hook_id`;
  for (const row of r) hookCache.delete(row.hook_id);
  return c.body(null, 204);
});
