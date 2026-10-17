import { useQuery } from '@tanstack/react-query';

import { getMetrics, listDomains, type MetricsResponse } from '@/api/resend';

export type Period = '24h' | '7d' | '30d';

const DAY = 86_400_000;
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

// ISO date in the device timezone (YYYY-MM-DD), for daily buckets.
function localDate(ms: number) {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// One request per period: twice the window, bucketed. The newer half draws the chart and totals,
// the older half gives the delta. Metrics responses are cached by Resend for up to 15 min anyway.
function windowFor(period: Period, now: number) {
  if (period === '24h') {
    return { start_date: new Date(now - 2 * DAY).toISOString(), granularity: 'hourly' as const, buckets: 24 };
  }
  const days = period === '7d' ? 7 : 30;
  return { start_date: localDate(now - (2 * days - 1) * DAY), granularity: 'daily' as const, buckets: days };
}

type Totals = { sent: number; delivered: number; bounced: number; opened: number };

function sum(rows: NonNullable<MetricsResponse['data']>): Totals {
  return rows.reduce<Totals>(
    (t, r) => ({
      sent: t.sent + (r.sent ?? 0),
      delivered: t.delivered + (r.delivered ?? 0),
      bounced: t.bounced + (r.bounced ?? 0),
      opened: t.opened + (r.unique_opened ?? 0),
    }),
    { sent: 0, delivered: 0, bounced: 0, opened: 0 },
  );
}

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

// Shared by the overview, the attention list and the team label.
export function useDomains() {
  return useQuery({ queryKey: ['domains'], staleTime: 5 * 60_000, queryFn: () => listDomains().then((r) => r.data) });
}

export function useOverview(period: Period) {
  const domains = useDomains();
  // Opens are only counted on domains with open tracking on. Without any, 0% would be misleading.
  const tracksOpens = domains.data?.some((d) => d.open_tracking) ?? true;
  const q = useQuery({
    queryKey: ['overview', period],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const w = windowFor(period, Date.now());
      const res = await getMetrics({
        start_date: w.start_date,
        granularity: w.granularity,
        metrics: ['sent', 'delivered', 'bounced', 'unique_opened'],
        byPeriod: true,
        timezone: tz,
      });
      const rows = res.data ?? [];
      const current = rows.slice(-w.buckets);
      const previous = rows.slice(0, Math.max(0, rows.length - w.buckets));
      const now = sum(current);
      const before = sum(previous);
      return {
        sent: now.sent,
        sentDelta: before.sent > 0 ? (now.sent - before.sent) / before.sent : null,
        deliveryRate: ratio(now.delivered, now.sent),
        openRate: ratio(now.opened, now.delivered),
        bounceRate: ratio(now.bounced, now.sent),
        bounced: now.bounced,
        bars: current.map((r) => r.sent ?? 0),
        // Bounce rate per bucket, for the widget sparkline.
        bounceBars: current.map((r) => ratio(r.bounced ?? 0, r.sent ?? 0) ?? 0),
      };
    },
  });
  return { ...q, data: q.data && { ...q.data, openRate: tracksOpens ? q.data.openRate : null } };
}

export type AttentionItem =
  | { kind: 'bounces'; count: number }
  | { kind: 'domain'; name: string; status: string };

// "Needs attention": bounces in the last hour and domains that are not verified.
export function useAttention() {
  const domains = useDomains();
  const bounces = useQuery({
    queryKey: ['bounces-1h'],
    staleTime: 2 * 60_000,
    queryFn: () => getMetrics({ start_date: new Date(Date.now() - 3_600_000).toISOString(), metrics: ['bounced'] }),
  });
  const ready = domains.data && bounces.data;
  const items: AttentionItem[] = [];
  const count = bounces.data?.totals.bounced ?? 0;
  if (count > 0) items.push({ kind: 'bounces', count });
  for (const d of domains.data ?? []) {
    if (d.status !== 'verified') items.push({ kind: 'domain', name: d.name, status: d.status });
  }
  return {
    data: ready ? items : undefined,
    isRefetching: domains.isRefetching || bounces.isRefetching,
    refetch: () => Promise.all([domains.refetch(), bounces.refetch()]),
  };
}
