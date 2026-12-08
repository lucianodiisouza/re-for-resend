import { withReq } from '@/api/client';
import { useQuery } from '@tanstack/react-query';

import { getMetrics, listDomains, type MetricName, type MetricsResponse } from '@/api/resend';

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

const METRICS: MetricName[] = [
  'sent',
  'delivered',
  'delivery_delayed',
  'failed',
  'suppressed',
  'bounced',
  'bounced_permanent',
  'bounced_transient',
  'unique_opened',
  'unique_clicked',
  'complained',
];

type Totals = Record<MetricName, number>;
type Row = NonNullable<MetricsResponse['data']>[number];

function sum(rows: Row[]): Totals {
  const t = Object.fromEntries(METRICS.map((m) => [m, 0])) as Totals;
  for (const r of rows) for (const m of METRICS) t[m] += r[m] ?? 0;
  return t;
}

// One bar of the chart: its own numbers, so a tap on it can show that day or hour.
export type Bucket = { period: string; sent: number; delivered: number; bounced: number; opened: number };

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

// Shared by the overview, the attention list and the team label.
export function useDomains() {
  return useQuery({ queryKey: ['domains'], staleTime: 5 * 60_000, refetchOnWindowFocus: true, queryFn: ({ signal }) => withReq({ signal }, () => listDomains().then((r) => r.data)) });
}

export function useOverview(period: Period) {
  const domains = useDomains();
  // Opens are only counted on domains with open tracking on. Without any, 0% would be misleading.
  const tracksOpens = domains.data?.some((d) => d.open_tracking) ?? true;
  const tracksClicks = domains.data?.some((d) => d.click_tracking) ?? true;
  const q = useQuery({
    queryKey: ['overview', period],
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: true,
    queryFn: ({ signal }) => withReq({ signal }, async () => {
      const w = windowFor(period, Date.now());
      const res = await getMetrics({
        start_date: w.start_date,
        granularity: w.granularity,
        metrics: METRICS,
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
        openRate: ratio(now.unique_opened, now.delivered),
        clickRate: ratio(now.unique_clicked, now.delivered),
        bounceRate: ratio(now.bounced, now.sent),
        complaintRate: ratio(now.complained, now.delivered),
        bounced: now.bounced,
        hardBounced: now.bounced_permanent,
        softBounced: now.bounced_transient,
        complained: now.complained,
        failed: now.failed,
        suppressed: now.suppressed,
        delayed: now.delivery_delayed,
        granularity: w.granularity,
        buckets: current.map<Bucket>((r) => ({
          period: r.period,
          sent: r.sent ?? 0,
          delivered: r.delivered ?? 0,
          bounced: r.bounced ?? 0,
          opened: r.unique_opened ?? 0,
        })),
        bars: current.map((r) => r.sent ?? 0),
        // Bounce rate per bucket, for the widget sparkline.
        bounceBars: current.map((r) => ratio(r.bounced ?? 0, r.sent ?? 0) ?? 0),
      };
    }),
  });
  return {
    ...q,
    data: q.data && {
      ...q.data,
      openRate: tracksOpens ? q.data.openRate : null,
      clickRate: tracksClicks ? q.data.clickRate : null,
    },
  };
}

// Sent per sending domain over the period, largest first. A separate request (the domain dimension),
// so the chart does not wait on it.
export function useDomainBreakdown(period: Period) {
  return useQuery({
    queryKey: ['overview-domains', period],
    staleTime: 5 * 60_000,
    queryFn: ({ signal }) => withReq({ signal }, async () => {
      const w = windowFor(period, Date.now());
      // The window above is twice the period (for the delta); here only the period itself.
      const start =
        period === '24h'
          ? new Date(Date.now() - DAY).toISOString()
          : localDate(Date.now() - ((period === '7d' ? 7 : 30) - 1) * DAY);
      const res = await getMetrics({
        start_date: start,
        granularity: w.granularity,
        metrics: ['sent', 'bounced'],
        byDomain: true,
        timezone: tz,
      });
      return (res.data ?? [])
        .map((r) => ({
          id: r.domain_id ?? r.domain_name ?? '',
          name: r.domain_name ?? r.domain_id ?? '—',
          sent: r.sent ?? 0,
          bounced: r.bounced ?? 0,
        }))
        .filter((r) => r.sent > 0)
        .sort((a, b) => b.sent - a.sent);
    }),
  });
}

export type AttentionItem =
  | { kind: 'bounces'; count: number }
  | { kind: 'domain'; id: string; name: string; status: string };

// "Needs attention": bounces in the last hour and domains that are not verified.
export function useAttention() {
  const domains = useDomains();
  const bounces = useQuery({
    queryKey: ['bounces-1h'],
    staleTime: 2 * 60_000,
    refetchOnWindowFocus: true,
    queryFn: ({ signal }) => withReq({ signal }, () => getMetrics({ start_date: new Date(Date.now() - 3_600_000).toISOString(), metrics: ['bounced'] })),
  });
  const ready = domains.data && bounces.data;
  const items: AttentionItem[] = [];
  const count = bounces.data?.totals.bounced ?? 0;
  if (count > 0) items.push({ kind: 'bounces', count });
  for (const d of domains.data ?? []) {
    if (d.status !== 'verified') items.push({ kind: 'domain', id: d.id, name: d.name, status: d.status });
  }
  return {
    data: ready ? items : undefined,
    isRefetching: domains.isRefetching || bounces.isRefetching,
    refetch: () => Promise.all([domains.refetch(), bounces.refetch()]),
  };
}
