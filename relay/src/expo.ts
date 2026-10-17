import { sql } from './db.ts';
import { env } from './env.ts';

// Expo Push (APNs/FCM underneath). Tickets are saved and checked later: a DeviceNotRegistered
// receipt means the token is dead and gets cleared so the relay stops sending to it.

type Message = {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: 'default';
  priority?: 'default' | 'normal' | 'high';
  interruptionLevel?: 'active' | 'critical' | 'passive' | 'time-sensitive';
  channelId?: string;
  categoryId?: string;
};
type Ticket = { status: 'ok'; id: string } | { status: 'error'; message?: string; details?: { error?: string } };

function headers() {
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${env.EXPO_ACCESS_TOKEN}` } : {}),
  };
}

export async function push(deviceId: string, token: string, msg: Omit<Message, 'to'>) {
  const res = await fetch(`${env.EXPO_PUSH_URL}/send`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify([{ to: token, sound: 'default', ...msg }]),
  });
  if (!res.ok) throw new Error(`expo push ${res.status}`);
  const json = (await res.json()) as { data?: Ticket[] };
  const ticket = json.data?.[0];
  if (!ticket) throw new Error('expo push: no ticket');
  if (ticket.status === 'ok') {
    await sql`insert into tickets (id, device_id) values (${ticket.id}, ${deviceId}) on conflict do nothing`;
    return true;
  }
  if (ticket.details?.error === 'DeviceNotRegistered') {
    await sql`update devices set push_token = null where id = ${deviceId}`;
    return false;
  }
  throw new Error(`expo push: ${ticket.details?.error ?? ticket.message ?? 'error'}`);
}

// Receipts are ready ~15 min after sending; older than a day they are gone, so those tickets are dropped.
export async function checkReceipts() {
  await sql`delete from tickets where created_at < now() - interval '1 day'`;
  const rows = await sql<{ id: string; device_id: string }[]>`
    select id, device_id from tickets where created_at < now() - interval '15 minutes' limit 1000`;
  if (!rows.length) return;
  const res = await fetch(`${env.EXPO_PUSH_URL}/getReceipts`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ ids: rows.map((r) => r.id) }),
  });
  if (!res.ok) throw new Error(`expo receipts ${res.status}`);
  const json = (await res.json()) as { data?: Record<string, { status: string; details?: { error?: string } }> };
  const dead = rows.filter((r) => json.data?.[r.id]?.details?.error === 'DeviceNotRegistered').map((r) => r.device_id);
  if (dead.length) await sql`update devices set push_token = null where id in ${sql(dead)}`;
  await sql`delete from tickets where id in ${sql(rows.map((r) => r.id))}`;
}
