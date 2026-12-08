import { createHash } from 'node:crypto';

// A Resend team id never stays on the relay: apps send SHA-256(team_id) in hex, and a raw id from an
// older build is hashed here, so both land on the same subscription.
export const toTeamRef = (s: string) =>
  /^[0-9a-f]{64}$/.test(s) ? s : createHash('sha256').update(s).digest('hex');

// The fields of a webhook's data that a push can use (see handleEvent in worker.ts). Everything else in
// Resend's payload (headers, tags, other recipients) is dropped before it is stored.
const KEEP = [
  'to',
  'from',
  'subject',
  'email_id',
  'inbox_id',
  'thread_id',
  'message_id',
  'id',
  'name',
  'status',
  'assignee_email',
] as const;

// email.sent only feeds a counter, so nothing of it is kept.
export function slimPayload(type: string, payload: { data?: unknown }) {
  if (type === 'email.sent') return { type, data: {} };
  const d = (payload.data && typeof payload.data === 'object' ? payload.data : {}) as Record<string, unknown>;
  const data: Record<string, unknown> = {};
  for (const k of KEEP) if (d[k] !== undefined) data[k] = d[k];
  // Of a bounce, only its class (type Permanent/Transient/Undetermined, subType such as MailboxFull):
  // the message and SMTP diagnostic can quote the recipient's address, so they are never stored.
  const b = d.bounce as Record<string, unknown> | undefined;
  const word = (v: unknown) => (typeof v === 'string' && /^[A-Za-z]{1,40}$/.test(v) ? v : undefined);
  if (type === 'email.bounced' && b && word(b.type)) data.bounce = { type: word(b.type), subType: word(b.subType) ?? null };
  // An assigned thread carries its subject inside `thread`; nothing else of the thread is kept.
  const th = d.thread as Record<string, unknown> | undefined;
  if (type === 'inbox.thread.assigned' && typeof th?.subject === 'string') data.subject = th.subject;
  return { type, data };
}
