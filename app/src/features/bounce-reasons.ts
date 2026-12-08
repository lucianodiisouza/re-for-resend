import { prefs as kv } from '@/lib/storage';

// Why an email bounced, as Resend classes it ("Permanent/General", "Transient/MailboxFull"). No API
// returns it: it comes only in the webhook, so the relay passes the class (never the message or the SMTP
// diagnostic) in the push, next to each email id. The app keeps the last few hundred here, so Bounces
// can show the reason whether it was opened from the push or later from Atividade.

const KEY = 'bounce.reasons';
const MAX = 300;

export type BounceReason = { type: string; subType: string | null };

function read(): [string, string][] {
  try {
    const v = JSON.parse(kv.get(KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

// From a push's data: `emailIds` and `reasons` run side by side ('' where Resend sent no class).
export function rememberReasons(data: { emailIds?: unknown; reasons?: unknown } | null | undefined) {
  const ids = Array.isArray(data?.emailIds) ? data.emailIds : [];
  const reasons = Array.isArray(data?.reasons) ? data.reasons : [];
  const fresh = ids
    .map((id, i) => [id, reasons[i]] as const)
    .filter((x): x is [string, string] => typeof x[0] === 'string' && typeof x[1] === 'string' && !!x[1]);
  if (!fresh.length) return;
  const known = new Set(fresh.map(([id]) => id));
  kv.set(KEY, JSON.stringify([...read().filter(([id]) => !known.has(id)), ...fresh].slice(-MAX)));
}

export function reasonOf(emailId: string): BounceReason | null {
  const r = read().find(([id]) => id === emailId)?.[1];
  if (!r) return null;
  const [type, subType] = r.split('/');
  return { type, subType: subType || null };
}
