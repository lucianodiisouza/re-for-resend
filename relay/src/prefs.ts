import { z } from 'zod';

// What a device wants pushed for one team. Stored as JSON on the subscription.

export const ALERT_EVENTS = [
  'email.bounced',
  'email.complained',
  'email.failed',
  'inbox.email.received',
  'domain.updated',
] as const;

// What the app subscribes the Resend webhook to: the alert events plus email.sent, only counted,
// so the bounce rate has a denominator.
export const WEBHOOK_EVENTS = ['email.sent', ...ALERT_EVENTS] as const;

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const prefsSchema = z.object({
  events: z
    .object(Object.fromEntries(ALERT_EVENTS.map((e) => [e, z.boolean()])) as Record<(typeof ALERT_EVENTS)[number], z.ZodBoolean>)
    .partial()
    .default({}),
  // Percent of sent emails bounced in the last hour; null turns the rule off.
  bounceThreshold: z.number().min(0.1).max(100).nullable().default(null),
  dnd: z
    .object({
      enabled: z.boolean().default(false),
      start: hhmm.default('23:00'),
      end: hhmm.default('08:00'),
      days: z.array(z.number().int().min(0).max(6)).default([0, 1, 2, 3, 4, 5, 6]),
      tz: z.string().default('UTC'),
      bypassThreshold: z.boolean().default(true),
      vips: z.array(z.email()).max(50).default([]),
    })
    .default({ enabled: false, start: '23:00', end: '08:00', days: [0, 1, 2, 3, 4, 5, 6], tz: 'UTC', bypassThreshold: true, vips: [] }),
  // Plantão: every alert goes out right away and loud, through do not disturb, until `until` (or off).
  onCall: z
    .object({ enabled: z.boolean().default(false), until: z.iso.datetime({ offset: true }).nullable().default(null) })
    .default({ enabled: false, until: null }),
  // Seconds alerts wait to be grouped into one push (0: one push per alert); byKind: one push per kind
  // instead of a mixed summary.
  grouping: z
    .object({ window: z.number().int().min(0).max(900).default(15), byKind: z.boolean().default(false) })
    .default({ window: 15, byKind: false }),
});

export type Prefs = z.infer<typeof prefsSchema>;

export const DEFAULT_EVENTS: Record<(typeof ALERT_EVENTS)[number], boolean> = {
  'email.bounced': true,
  'email.complained': true,
  'email.failed': false,
  'inbox.email.received': true,
  'domain.updated': true,
};

export function readPrefs(raw: unknown): Prefs {
  const p = prefsSchema.parse(raw ?? {});
  return { ...p, events: { ...DEFAULT_EVENTS, ...p.events } };
}

export function wants(p: Prefs, event: string) {
  return (p.events as Record<string, boolean | undefined>)[event] ?? false;
}
