import { PgBoss } from 'pg-boss';

import { sql } from './db.ts';
import { env } from './env.ts';
import { hookCache } from './hook-cache.ts';
import { checkReceipts, push } from './expo.ts';
import { compose, type Item, type Kind } from './messages.ts';
import { muted, readPrefs, wants } from './prefs.ts';
import { batches, crossesThreshold, dndEnd, groupDelay, inDnd, onCall, pushData } from './rules.ts';

// The webhook handler only verifies, stores and enqueues. Everything else happens here, so a failure
// in rules or push leaves the event stored and retried instead of lost.

export const boss = new PgBoss(env.DATABASE_URL);
boss.on('error', (e) => console.error('pg-boss', e));

export async function startWorker() {
  await boss.start();
  await boss.createQueue('event', { retryLimit: 5, retryBackoff: true });
  // "short": at most one queued flush per subscription, which is what coalesces nearby events.
  await boss.createQueue('flush', { policy: 'short', retryLimit: 3, retryBackoff: true });
  await boss.createQueue('receipts');
  await boss.createQueue('cleanup');
  // Events arrive in bursts: fetch them in batches, and while a batch comes back full keep fetching
  // with no pause (otherwise a worker does one batch per polling interval, 50 events a second).
  await boss.work<{ eventId: string }>(
    'event',
    { batchSize: 50, pollingIntervalSeconds: 1, burstWhenBatchFull: true, localConcurrency: 4 },
    async (jobs) => {
      for (const job of jobs) await handleEvent(job.data.eventId);
    },
  );
  // One worker, so two flushes of the same subscription never run at once (the queue holds at most one
  // per subscription, and a batch is done before the next fetch). The jobs of a batch are for different
  // subscriptions, so they run side by side.
  await boss.work<{ subscriptionId: string }>(
    'flush',
    { batchSize: 20, pollingIntervalSeconds: 1, burstWhenBatchFull: true },
    async (jobs) => {
      await Promise.all(jobs.map((job) => flush(job.data.subscriptionId)));
    },
  );
  await boss.work('receipts', checkReceipts);
  await boss.work('cleanup', cleanup);
  await boss.schedule('receipts', '*/15 * * * *');
  await boss.schedule('cleanup', '17 3 * * *');
}

export const enqueueEvent = (eventId: string) => boss.send('event', { eventId });

// Items arriving within the grouping window (seconds, or until a date) become one push.
const scheduleFlush = (subscriptionId: string, after: Date | number) =>
  boss.send('flush', { subscriptionId }, { singletonKey: subscriptionId, startAfter: after });

type EventRow = {
  id: string;
  subscription_id: string;
  device_id: string;
  type: string;
  payload: { data?: Record<string, unknown> } | null;
  prefs: unknown;
  last_threshold_at: Date | null;
};

const addr = (v: unknown) => {
  const raw = Array.isArray(v) ? String(v[0] ?? '') : typeof v === 'string' ? v : '';
  return (raw.match(/<([^>]+)>/)?.[1] ?? raw).trim().toLowerCase();
};
const domainOf = (v: unknown) => addr(v).split('@')[1] ?? '';

export async function handleEvent(eventId: string) {
  const [ev] = await sql<EventRow[]>`
    select e.id, e.subscription_id, s.device_id, e.type, e.payload, s.prefs, s.last_threshold_at
    from events e join subscriptions s on s.id = e.subscription_id
    where e.id = ${eventId} and e.processed_at is null`;
  if (!ev) return;
  const prefs = readPrefs(ev.prefs);
  const d = ev.payload?.data ?? {};
  const items: (Item & { bypass?: boolean })[] = [];
  const minute = new Date(Math.floor(Date.now() / 60_000) * 60_000);
  const pick = (kind: Kind, data: Record<string, unknown>, bypass = false) => items.push({ kind, data, bypass });

  switch (ev.type) {
    case 'email.sent':
      await sql`
        insert into counters (subscription_id, minute, sent) values (${ev.subscription_id}, ${minute}, 1)
        on conflict (subscription_id, minute) do update set sent = counters.sent + 1`;
      break;
    case 'email.bounced': {
      await sql`
        insert into counters (subscription_id, minute, bounced) values (${ev.subscription_id}, ${minute}, 1)
        on conflict (subscription_id, minute) do update set bounced = counters.bounced + 1`;
      const b = d.bounce as { type?: string; subType?: string | null } | undefined;
      if (wants(prefs, ev.type) && !muted(prefs, domainOf(d.to)))
        pick('bounce', {
          to: d.to,
          subject: d.subject,
          emailId: d.email_id,
          bounceType: b?.type,
          bounceSubType: b?.subType ?? undefined,
        });
      const [c] = await sql<{ sent: number; bounced: number }[]>`
        select coalesce(sum(sent), 0)::int as sent, coalesce(sum(bounced), 0)::int as bounced
        from counters where subscription_id = ${ev.subscription_id} and minute > now() - interval '1 hour'`;
      if (c && crossesThreshold(prefs, c.sent, c.bounced, ev.last_threshold_at)) {
        // Bounces of one team can be handled side by side: only the one that moves last_threshold_at
        // from the value it read sends the alert.
        const claimed = await sql`
          update subscriptions set last_threshold_at = now()
          where id = ${ev.subscription_id} and last_threshold_at is not distinct from ${ev.last_threshold_at}`;
        if (claimed.count) {
          const rate = Math.round((c.bounced / c.sent) * 1000) / 10;
          pick('threshold', { rate, sent: c.sent, bounced: c.bounced }, prefs.dnd.bypassThreshold);
        }
      }
      break;
    }
    case 'email.complained':
      if (wants(prefs, ev.type) && !muted(prefs, domainOf(d.to)))
        pick('complaint', { to: d.to, subject: d.subject, emailId: d.email_id });
      break;
    case 'email.failed':
      if (wants(prefs, ev.type)) pick('failed', { to: d.to, subject: d.subject, emailId: d.email_id });
      break;
    case 'inbox.email.received':
      if (wants(prefs, ev.type))
        pick(
          'received',
          {
            from: d.from,
            to: d.to,
            subject: d.subject,
            inboxId: d.inbox_id,
            threadId: d.thread_id,
            messageId: d.email_id ?? d.message_id ?? d.id,
          },
          prefs.dnd.vips.includes(addr(d.from)),
        );
      break;
    case 'domain.updated':
      if (wants(prefs, ev.type)) pick('domain', { name: d.name, status: d.status, domainId: d.id });
      break;
    case 'email.delivery_delayed':
      if (wants(prefs, ev.type)) pick('delayed', { to: d.to, subject: d.subject, emailId: d.email_id });
      break;
    case 'email.suppressed':
      if (wants(prefs, ev.type)) pick('suppressed', { to: d.to, subject: d.subject, emailId: d.email_id });
      break;
    case 'domain.deleted':
      if (wants(prefs, ev.type)) pick('domainDeleted', { name: d.name, domainId: d.id });
      break;
    case 'inbox.thread.assigned':
      if (wants(prefs, ev.type))
        pick('assigned', { assignee: d.assignee_email, subject: d.subject, inboxId: d.inbox_id, threadId: d.thread_id });
      break;
  }

  await sql.begin(async (tx) => {
    for (const i of items) {
      await tx`insert into pending (subscription_id, kind, data, bypass)
               values (${ev.subscription_id}, ${i.kind}, ${tx.json(i.data as never)}, ${i.bypass ?? false})`;
    }
    // Content is not kept once the event is handled.
    await tx`update events set processed_at = now(), payload = null where id = ${ev.id}`;
    if (ev.type !== 'email.sent') {
      await tx`insert into daily (subscription_id, day, received) values (${ev.subscription_id}, current_date, 1)
               on conflict (subscription_id, day) do update set received = daily.received + 1`;
    }
  });
  if (items.length) await scheduleFlush(ev.subscription_id, groupDelay(prefs));
}

type PendingRow = { id: string; kind: Kind; data: Record<string, unknown>; bypass: boolean; created_at: Date };

export async function flush(subscriptionId: string) {
  const [sub] = await sql<
    { prefs: unknown; label: string | null; team_ref: string; device_id: string; push_token: string | null; locale: string }[]
  >`
    select s.prefs, s.label, s.team_ref, d.id as device_id, d.push_token, d.locale
    from subscriptions s join devices d on d.id = s.device_id where s.id = ${subscriptionId}`;
  if (!sub) return;
  const rows = await sql<PendingRow[]>`
    select id, kind, data, bypass, created_at from pending where subscription_id = ${subscriptionId} order by id`;
  if (!rows.length) return;
  // Without a token there is nowhere to send; items older than a day stop being news.
  if (!sub.push_token) {
    await sql`delete from pending where subscription_id = ${subscriptionId} and created_at < now() - interval '1 day'`;
    return;
  }
  const prefs = readPrefs(sub.prefs);
  const quiet = inDnd(prefs);
  const now = quiet ? rows.filter((r) => r.bypass) : rows;
  if (quiet && now.length < rows.length) await scheduleFlush(subscriptionId, dndEnd(prefs));
  if (!now.length) return;

  // Anything that waited well past the grouping window was held by do not disturb.
  const held = now.some((r) => Date.now() - new Date(r.created_at).getTime() > (prefs.grouping.window + 60) * 1000);
  // On call: high priority, Time Sensitive on iOS, the app's "oncall" channel on Android.
  const loud = onCall(prefs)
    ? ({ priority: 'high', interruptionLevel: 'time-sensitive', channelId: 'oncall' } as const)
    : {};
  for (const batch of batches(now, prefs)) {
    const msg = compose(batch, sub.locale, sub.label, held);
    const { categoryId, data } = pushData(batch);
    const delivered = await push(sub.device_id, sub.push_token, {
      ...msg,
      ...loud,
      ...(categoryId ? { categoryId } : {}),
      data: { subscriptionId, teamRef: sub.team_ref, ...data, ...(loud.priority ? { onCall: true } : {}) },
    });
    await sql.begin(async (tx) => {
      await tx`delete from pending where id in ${tx(batch.map((r) => r.id))}`;
      if (delivered) {
        await tx`insert into daily (subscription_id, day, delivered) values (${subscriptionId}, current_date, ${batch.length})
                 on conflict (subscription_id, day) do update set delivered = daily.delivered + ${batch.length}`;
      }
    });
    if (!delivered) return; // Token gone; the rest would fail the same way.
  }
}

async function cleanup() {
  await sql`delete from events where received_at < now() - interval '7 days'`;
  // Notifications that never went out (push errors, a token that stopped working) are not kept.
  await sql`delete from pending where created_at < now() - interval '2 days'`;
  // An install that hasn't opened the app in DEVICE_RETENTION_DAYS (uninstalled, most likely) goes,
  // with its subscriptions; its webhooks then get 404s and Resend disables them.
  await sql`delete from devices where last_seen < now() - make_interval(days => ${env.DEVICE_RETENTION_DAYS})`;
  hookCache.clear(); // those devices took their subscriptions with them
  await sql`delete from counters where minute < now() - interval '2 hours'`;
  await sql`delete from daily where day < current_date - 30`;
}
