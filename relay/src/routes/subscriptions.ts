import { Hono } from 'hono';
import { z } from 'zod';

import { newHookId, requireDevice, type Env } from '../auth.ts';
import { sql } from '../db.ts';
import { deviceIsPro } from '../entitlement.ts';
import { env } from '../env.ts';
import { prefsSchema, readPrefs, WEBHOOK_EVENTS } from '../prefs.ts';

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
};

// rulesActive: false when the device is neither Pro nor in the trial, so the app can show the advanced
// rules as paused (they stay stored and come back after a purchase).
const view = (r: Row, pro: boolean) => ({
  id: r.id,
  teamRef: r.team_ref,
  label: r.label,
  hookUrl: `${env.PUBLIC_URL}/hook/${r.hook_id}`,
  webhookId: r.webhook_id,
  connected: !!r.signing_secret,
  prefs: readPrefs(r.prefs),
  rulesActive: pro,
  lastEventAt: r.last_event_at,
  today: { received: r.received, delivered: r.delivered },
  events: WEBHOOK_EVENTS,
});

const select = (deviceId: string) => sql<Row[]>`
  select s.id, s.team_ref, s.label, s.hook_id, s.webhook_id, s.signing_secret, s.prefs, s.last_event_at,
         coalesce(d.received, 0)::int as received, coalesce(d.delivered, 0)::int as delivered
  from subscriptions s
  left join daily d on d.subscription_id = s.id and d.day = current_date
  where s.device_id = ${deviceId}
  order by s.created_at`;

subscriptions.get('/', async (c) => {
  const id = c.get('device').id;
  const pro = await deviceIsPro(id);
  return c.json((await select(id)).map((r) => view(r, pro)));
});

// Step 1: reserve a hook URL. The app then creates the Resend webhook with the user's own token
// (the relay never sees it) and comes back with the webhook id and signing secret (step 2).
subscriptions.post('/', async (c) => {
  const body = z
    .object({ teamRef: z.string().min(1).max(100), label: z.string().max(100).nullable().optional(), prefs: prefsSchema.optional() })
    .parse(await c.req.json());
  const deviceId = c.get('device').id;
  await sql`
    insert into subscriptions (device_id, team_ref, label, hook_id, prefs)
    values (${deviceId}, ${body.teamRef}, ${body.label ?? null}, ${newHookId()}, ${sql.json((body.prefs ?? {}) as never)})
    on conflict (device_id, team_ref) do update set label = excluded.label`;
  const row = (await select(deviceId)).find((r) => r.team_ref === body.teamRef)!;
  return c.json(view(row, await deviceIsPro(deviceId)), 201);
});

subscriptions.put('/:id/webhook', async (c) => {
  const body = z
    .object({ webhookId: z.string().min(1).max(100), signingSecret: z.string().regex(/^whsec_[A-Za-z0-9+/=]+$/) })
    .parse(await c.req.json());
  const r = await sql`
    update subscriptions set webhook_id = ${body.webhookId}, signing_secret = ${body.signingSecret}
    where id = ${c.req.param('id')} and device_id = ${c.get('device').id}`;
  return r.count ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404);
});

subscriptions.patch('/:id', async (c) => {
  const body = z
    .object({ prefs: prefsSchema.optional(), label: z.string().max(100).nullable().optional() })
    .parse(await c.req.json());
  const id = c.req.param('id');
  const deviceId = c.get('device').id;
  if (body.prefs) await sql`update subscriptions set prefs = ${sql.json(body.prefs as never)} where id = ${id} and device_id = ${deviceId}`;
  if (body.label !== undefined) await sql`update subscriptions set label = ${body.label} where id = ${id} and device_id = ${deviceId}`;
  const row = (await select(deviceId)).find((r) => r.id === id);
  return row ? c.json(view(row, await deviceIsPro(deviceId))) : c.json({ error: 'not_found' }, 404);
});

// The app removes the Resend webhook itself (it has the token); here only the relay side goes.
subscriptions.delete('/:id', async (c) => {
  await sql`delete from subscriptions where id = ${c.req.param('id')} and device_id = ${c.get('device').id}`;
  return c.body(null, 204);
});
