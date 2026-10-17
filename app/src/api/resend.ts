import { api } from './client';

// Typed slices of the Resend API that the app uses. Field names follow the API as-is.

export type MetricName = 'sent' | 'delivered' | 'bounced' | 'unique_opened';

export type MetricsResponse = {
  object: 'metrics';
  start_date: string;
  end_date: string;
  granularity: 'hourly' | 'daily' | 'weekly' | 'monthly';
  totals: Partial<Record<MetricName, number>>;
  data?: ({ period: string } & Partial<Record<MetricName, number>>)[];
};

export function getMetrics(q: {
  start_date: string;
  end_date?: string;
  granularity?: 'hourly' | 'daily';
  metrics: MetricName[];
  byPeriod?: boolean;
  timezone?: string;
}) {
  return api<MetricsResponse>('/emails/metrics', {
    query: {
      start_date: q.start_date,
      end_date: q.end_date,
      granularity: q.granularity,
      metrics: q.metrics,
      dimensions: q.byPeriod ? ['period'] : undefined,
      timezone: q.timezone,
    },
  });
}

export type DomainStatus =
  | 'not_started'
  | 'pending'
  | 'verified'
  | 'failed'
  | 'temporary_failure'
  | 'partially_verified'
  | 'partially_failed';

export type Domain = {
  id: string;
  name: string;
  status: DomainStatus;
  created_at: string;
  region: string;
  open_tracking?: boolean;
  click_tracking?: boolean;
};

export function listDomains() {
  return api<{ object: 'list'; has_more: boolean; data: Domain[] }>('/domains');
}
