import { BATCH_MAX, sendBatch, type BatchEmailBody } from '@/api/resend';
import { useAction } from '@/features/actions';

// "Send separately": one email per recipient through POST /emails/batch, so each person sees only
// their own address. Recipients go in groups of up to 100 (the API limit), one request per group,
// one after the other so a long list stays under the team's rate limit.

// More than this is a campaign: Broadcasts fit it better, and 10 requests already take a while.
export const BATCH_RECIPIENTS_MAX = 1000;

// One request: the recipients it carries and its idempotency key. A group keeps its key across
// retries, so resending a group whose answer never arrived can't deliver it twice.
export type BatchGroup = { to: string[]; key: string };

// A group that did not fully go out, with the reason per recipient.
export type BatchFailure = { to: string[]; reasons: Record<string, string>; key: string };

export type BatchResult = { sent: number; failed: BatchFailure[] };

// Every request was answered with nothing sent: the mutation fails (for analytics and the alert),
// and the screen still gets the per-recipient detail to offer a retry.
export class BatchSendError extends Error {
  constructor(public result: BatchResult) {
    super(Object.values(result.failed[0]?.reasons ?? {})[0] ?? 'batch_failed');
  }
}

export function chunk(list: string[], size = BATCH_MAX) {
  const out: string[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

const emailsFor = (base: BatchEmailBody, to: string[]): BatchEmailBody[] => to.map((r) => ({ ...base, to: [r] }));

// The body the API receives for one group: the key is tied to it (`sig` in the screen).
export const groupSig = (base: BatchEmailBody, to: string[]) => JSON.stringify(emailsFor(base, to));

async function run(base: BatchEmailBody, groups: BatchGroup[], notSent: string): Promise<BatchResult> {
  const r: BatchResult = { sent: 0, failed: [] };
  for (let g = 0; g < groups.length; g++) {
    const { to, key } = groups[g];
    try {
      const res = await sendBatch(emailsFor(base, to), key);
      const reasons: Record<string, string> = {};
      for (const e of res.errors ?? []) if (to[e.index]) reasons[to[e.index]] = e.message;
      const bad = Object.keys(reasons);
      r.sent += to.length - bad.length;
      // Only the rejected ones go back out, as a new body: those were never sent, so a new key is safe.
      if (bad.length) r.failed.push({ to: bad, reasons, key: '' });
    } catch (e) {
      // The whole request failed, or its answer was lost: retried as the same group with the same key.
      const msg = e instanceof Error ? e.message : 'error';
      r.failed.push({ to, reasons: Object.fromEntries(to.map((x) => [x, msg])), key });
      // The next groups would most likely fail the same way; they stay unsent, with their own keys.
      for (const rest of groups.slice(g + 1))
        r.failed.push({ to: rest.to, reasons: Object.fromEntries(rest.to.map((x) => [x, notSent])), key: rest.key });
      break;
    }
  }
  if (!r.sent && r.failed.length) throw new BatchSendError(r);
  return r;
}

export const useSendBatch = () =>
  useAction(
    {
      event: 'email_batch_sent',
      props: (v: { base: BatchEmailBody; groups: BatchGroup[]; retry?: boolean }) => ({
        recipients: v.groups.reduce((n, g) => n + g.to.length, 0),
        requests: v.groups.length,
        retry: !!v.retry,
        scheduled: !!v.base.scheduled_at,
        html: !!v.base.html,
        template: !!v.base.template,
        topic: !!v.base.topic_id,
        tags: v.base.tags?.length ?? 0,
      }),
    },
    ({ base, groups, notSent }: { base: BatchEmailBody; groups: BatchGroup[]; retry?: boolean; notSent: string }) =>
      run(base, groups, notSent),
    () => [['emails']],
  );
