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
  'not_started' | 'pending' | 'verified' | 'failed' | 'temporary_failure' | 'partially_verified' | 'partially_failed';

export type Domain = {
  id: string;
  name: string;
  status: DomainStatus;
  created_at: string;
  region: string;
  open_tracking?: boolean;
  click_tracking?: boolean;
};

export type RecordStatus = 'not_started' | 'pending' | 'verified' | 'failed' | 'temporary_failure';

export type DnsRecord = {
  record: 'SPF' | 'DKIM' | 'DMARC' | 'Tracking' | 'Receiving' | string;
  name: string;
  type: string;
  value: string;
  ttl: string;
  status: RecordStatus;
  priority?: number;
};

export type DomainDetail = Domain & {
  tracking_subdomain?: string;
  capabilities?: { sending?: string; receiving?: string };
  records: DnsRecord[];
};

export function getDomain(id: string) {
  return api<DomainDetail>(`/domains/${encodeURIComponent(id)}`);
}

export function verifyDomain(id: string) {
  return api<{ id: string }>(`/domains/${encodeURIComponent(id)}/verify`, { method: 'POST' });
}

export function listDomains() {
  return api<{ object: 'list'; has_more: boolean; data: Domain[] }>('/domains');
}

// last_event values seen on sent emails (webhook event names without the "email." prefix).
export type EmailEvent =
  | 'queued'
  | 'scheduled'
  | 'sent'
  | 'delivered'
  | 'delivery_delayed'
  | 'opened'
  | 'clicked'
  | 'bounced'
  | 'complained'
  | 'failed'
  | 'suppressed'
  | 'canceled';

export type EmailSummary = {
  id: string;
  to: string[];
  from: string;
  created_at: string;
  subject: string;
  cc: string[] | null;
  bcc: string[] | null;
  reply_to: string[] | null;
  last_event: EmailEvent;
  scheduled_at: string | null;
};

export type Email = EmailSummary & {
  html: string | null;
  text: string | null;
  tags?: { name: string; value: string }[];
};

export function listEmails(q: { limit?: number; after?: string } = {}) {
  return api<{ object: 'list'; has_more: boolean; data: EmailSummary[] }>('/emails', { query: q });
}

export function getEmail(id: string) {
  return api<Email>(`/emails/${encodeURIComponent(id)}`);
}

export function shareEmail(id: string, expires_in = '48h') {
  return api<{ id: string; url: string }>(`/emails/${encodeURIComponent(id)}/share`, {
    method: 'POST',
    body: { expires_in },
  });
}

export function cancelEmail(id: string) {
  return api<{ id: string }>(`/emails/${encodeURIComponent(id)}/cancel`, { method: 'POST' });
}

export function sendEmail(body: {
  from: string;
  to: string[];
  subject: string;
  html?: string;
  text?: string;
  cc?: string[];
  bcc?: string[];
  reply_to?: string[];
  tags?: { name: string; value: string }[];
}) {
  return api<{ id: string }>('/emails', { method: 'POST', body });
}

// Retrieve and list return no token suffix and no permission: only name and usage dates.
export type ApiKey = { id: string; name: string; created_at: string; last_used_at: string | null };

export function listApiKeys() {
  return api<{ object: 'list'; has_more: boolean; data: ApiKey[] }>('/api-keys');
}

export function deleteApiKey(id: string) {
  return api<unknown>(`/api-keys/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export type Webhook = {
  id: string;
  created_at: string;
  status: 'enabled' | 'disabled';
  endpoint: string;
  events: string[];
};

export function listWebhooks() {
  return api<{ object: 'list'; has_more: boolean; data: Webhook[] }>('/webhooks');
}

export function updateWebhook(id: string, body: { status?: Webhook['status'] }) {
  return api<{ id: string }>(`/webhooks/${encodeURIComponent(id)}`, { method: 'PATCH', body });
}

export type LogEntry = {
  id: string;
  created_at: string;
  endpoint: string;
  method: string;
  response_status: number;
  user_agent: string | null;
};

// request_body and response_body mirror the logged call, so their shape depends on the endpoint.
export type Log = LogEntry & { request_body?: unknown; response_body?: unknown };

export function listLogs(q: { limit?: number; after?: string } = {}) {
  return api<{ object: 'list'; has_more: boolean; data: LogEntry[] }>('/logs', { query: q });
}

export function getLog(id: string) {
  return api<Log>(`/logs/${encodeURIComponent(id)}`);
}
