import { File } from 'expo-file-system';

import { api, currentReq } from './client';

// Typed slices of the Resend API that the app uses. Field names follow the API as-is.

export type MetricName =
  | 'sent'
  | 'delivered'
  | 'delivery_delayed'
  | 'failed'
  | 'suppressed'
  | 'bounced'
  | 'bounced_transient'
  | 'bounced_permanent'
  | 'unique_opened'
  | 'unique_clicked'
  | 'complained';

export type MetricsResponse = {
  object: 'metrics';
  start_date: string;
  end_date: string;
  granularity: 'hourly' | 'daily' | 'weekly' | 'monthly';
  totals: Partial<Record<MetricName, number>>;
  // `period` with the period dimension, `domain_id`/`domain_name` with the domain dimension.
  data?: ({ period: string; domain_id?: string; domain_name?: string } & Partial<Record<MetricName, number>>)[];
};

export function getMetrics(q: {
  start_date: string;
  end_date?: string;
  granularity?: 'hourly' | 'daily';
  metrics: MetricName[];
  byPeriod?: boolean;
  byDomain?: boolean;
  timezone?: string;
}) {
  const dimensions = [q.byPeriod && 'period', q.byDomain && 'domain'].filter(Boolean) as string[];
  return api<MetricsResponse>('/emails/metrics', {
    query: {
      start_date: q.start_date,
      end_date: q.end_date,
      granularity: q.granularity,
      metrics: q.metrics,
      dimensions: dimensions.length ? dimensions : undefined,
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
  // Not in the Retrieve Domain reference; read when the API sends it.
  tls?: DomainTls;
  capabilities?: { sending?: string; receiving?: string };
  records: DnsRecord[];
};

export function getDomain(id: string) {
  return api<DomainDetail>(`/domains/${encodeURIComponent(id)}`);
}

export function verifyDomain(id: string) {
  return api<{ id: string }>(`/domains/${encodeURIComponent(id)}/verify`, { method: 'POST' });
}

// GET /usage: plan limits and what was used. `limit` is null where the plan has no cap (the daily email
// quota on a paid plan, segments on a paid contacts plan, broadcasts always).
export type Quota = { used: number; limit: number | null };
export type EmailQuota = Quota & { sent: number; received: number; resets_at: string };
export type Usage = {
  object: 'usage';
  emails: { daily: EmailQuota; monthly: EmailQuota };
  contacts: Quota;
  segments: Quota;
  broadcasts: Quota;
  ai_credits: Quota & { next_increase_at: string | null };
  automation_runs: Quota & { resets_at: string };
  domains: Quota;
  rate_limit: { limit: number; duration: string };
};

export function getUsage() {
  return api<Usage>('/usage');
}

// Without `limit` the API returns every item in one response.
export function listDomains() {
  return api<List<Domain>>('/domains');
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

export function getEmail(id: string, team?: string) {
  return api<Email>(`/emails/${encodeURIComponent(id)}`, { team });
}

// ---- Received emails (inbound on a receiving domain, outside Inboxes) ----

export type ReceivedAttachmentMeta = {
  id: string;
  filename: string;
  content_type: string;
  content_disposition: string | null;
  content_id: string | null;
  size: number;
};
export type ReceivedSummary = {
  id: string;
  to: string[];
  from: string;
  created_at: string;
  subject: string;
  cc: string[];
  bcc: string[];
  reply_to: string[];
  message_id: string;
  attachments: ReceivedAttachmentMeta[];
};
export type AuthResult = 'pass' | 'fail' | 'gray' | 'processing_failed' | 'unknown';
export type ReceivedEmail = ReceivedSummary & {
  html: string | null;
  text: string | null;
  headers: Record<string, string> | null;
  received_for?: string[];
  authentication: { spf: AuthResult; dkim: AuthResult; dmarc: AuthResult } | null;
  raw: { download_url: string; expires_at: string } | null;
};
export type ReceivedAttachment = ReceivedAttachmentMeta & { download_url: string; expires_at: string };

export function listReceived(q: { limit?: number; after?: string; to?: string } = {}) {
  return api<List<ReceivedSummary>>('/emails/receiving', { query: q });
}

export function getReceived(id: string) {
  return api<ReceivedEmail>(`/emails/receiving/${enc(id)}`);
}

// Download URLs are signed and short-lived: fetched when the email opens, never persisted.
export function listReceivedAttachments(id: string) {
  return api<List<ReceivedAttachment>>(`/emails/receiving/${enc(id)}/attachments`, { query: { limit: 100 } });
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

export type OutgoingAttachment = { filename: string; content: string; content_type?: string };

export type SendEmailBody = {
  from: string;
  to: string[];
  // Optional with a template that has its own default subject.
  subject?: string;
  html?: string;
  text?: string;
  cc?: string[];
  bcc?: string[];
  reply_to?: string[];
  tags?: { name: string; value: string }[];
  // Custom email headers (X-Entity-Ref-ID, List-Unsubscribe…).
  headers?: Record<string, string>;
  // ISO 8601 or natural language ("in 1 hour"), per the API.
  scheduled_at?: string;
  topic_id?: string;
  // Base64 content; at most 40 MB per email after encoding.
  attachments?: OutgoingAttachment[];
  // A published template (id or alias). Excludes html and text.
  template?: { id: string; variables?: Record<string, string | number> };
};

// `idempotencyKey`: the same key for the same email, so a retry after a dropped connection can never
// send it twice. Resend keeps keys for 24 h and answers a reused key with the first result.
export function sendEmail(body: SendEmailBody, idempotencyKey?: string) {
  return api<{ id: string }>('/emails', {
    method: 'POST',
    body,
    headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
  });
}

// Retrieve and list return no token suffix and no permission: only name and usage dates.
export type ApiKey = { id: string; name: string; created_at: string; last_used_at: string | null };

// Without `limit` the API returns every item in one response.
export function listApiKeys() {
  return api<List<ApiKey>>('/api-keys');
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
  return listAll<Webhook>('/webhooks');
}

// What Resend delivered to a webhook endpoint, and how each attempt went.
export type WebhookEventStatus = 'success' | 'failed' | 'attempting' | 'pending';
export type WebhookEvent = { id: string; type: string; created_at: string; status: WebhookEventStatus };
export type WebhookEventDetail = WebhookEvent & { next_attempt_at: string | null; payload: unknown };
export type WebhookAttempt = { id: string; http_status_code: number | null; response: string | null; sent_at: string };

export function listWebhookEvents(id: string, q: { limit?: number; after?: string } = {}) {
  return api<List<WebhookEvent>>(`/webhooks/${enc(id)}/events`, { query: q });
}

export function getWebhookEvent(id: string, eventId: string) {
  return api<WebhookEventDetail>(`/webhooks/${enc(id)}/events/${enc(eventId)}`);
}

export function listWebhookAttempts(id: string, eventId: string, q: { limit?: number; after?: string } = {}) {
  return api<List<WebhookAttempt>>(`/webhooks/${enc(id)}/events/${enc(eventId)}/attempts`, { query: q });
}

// Queues one more delivery of the same event.
export function replayWebhookEvent(id: string, eventId: string) {
  return api<{ id: string }>(`/webhooks/${enc(id)}/events/${enc(eventId)}/replay`, { method: 'POST' });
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

type List<T> = { object: 'list'; has_more: boolean; data: T[] };

// Every page of a short list that the API pages by default (webhooks, topics, inboxes: 20 per page
// unless asked), 100 per request.
// Most accounts fit in one request; the cap keeps a huge account from spending the rate limit here.
export async function listAll<T extends { id: string }>(path: string, maxPages = 10): Promise<List<T>> {
  const req = currentReq();
  const data: T[] = [];
  let after: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const r = await api<List<T>>(path, { ...req, query: { limit: 100, after } });
    data.push(...r.data);
    after = r.data.at(-1)?.id;
    if (!r.has_more || !after) return { object: 'list', has_more: false, data };
  }
  return { object: 'list', has_more: true, data };
}
const enc = encodeURIComponent;

export type BroadcastStatus = 'draft' | 'scheduled' | 'queued' | 'sending' | 'sent' | 'canceled' | string;

export type BroadcastSummary = {
  id: string;
  name: string | null;
  segment_id: string | null;
  status: BroadcastStatus;
  created_at: string;
  scheduled_at: string | null;
  sent_at: string | null;
};

export type Broadcast = BroadcastSummary & {
  from: string | null;
  subject: string | null;
  reply_to: string[] | string | null;
  preview_text: string | null;
  html: string | null;
  text: string | null;
  topic_id: string | null;
};

export function listBroadcasts(q: { limit?: number; after?: string } = {}) {
  return api<List<BroadcastSummary>>('/broadcasts', { query: q });
}

export function getBroadcast(id: string) {
  return api<Broadcast>(`/broadcasts/${enc(id)}`);
}

export function cancelBroadcast(id: string) {
  return api<{ id: string }>(`/broadcasts/${enc(id)}/cancel`, { method: 'POST' });
}

export type TemplateSummary = {
  id: string;
  name: string;
  alias: string | null;
  status: 'draft' | 'published' | string;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type TemplateVariable = { id: string; key: string; type: string; fallback_value: string | number | null };

export type Template = TemplateSummary & {
  from: string | null;
  subject: string | null;
  html: string | null;
  text: string | null;
  variables: TemplateVariable[] | null;
  has_unpublished_versions?: boolean;
  reply_to?: string | string[] | null;
};

export function listTemplates(q: { limit?: number; after?: string } = {}) {
  return api<List<TemplateSummary>>('/templates', { query: q });
}

export function getTemplate(id: string) {
  return api<Template>(`/templates/${enc(id)}`);
}

export type Contact = {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  created_at: string;
  unsubscribed: boolean;
};

export type ContactDetail = Contact & {
  properties?: Record<string, { value: unknown; type: string }>;
};

export function listContacts(q: { limit?: number; after?: string; segment_id?: string } = {}) {
  return api<List<Contact>>('/contacts', { query: q });
}

export function getContact(id: string) {
  return api<ContactDetail>(`/contacts/${enc(id)}`);
}

export type ContactPatch = {
  first_name?: string | null;
  last_name?: string | null;
  unsubscribed?: boolean;
  // Custom property key -> value; null clears it.
  properties?: Record<string, string | number | null>;
};

export function updateContact(id: string, body: ContactPatch) {
  return api<{ id: string }>(`/contacts/${enc(id)}`, { method: 'PATCH', body });
}

export function addContactToSegment(id: string, segmentId: string) {
  return api<{ id: string }>(`/contacts/${enc(id)}/segments/${enc(segmentId)}`, { method: 'POST' });
}

export function removeContactFromSegment(id: string, segmentId: string) {
  return api<unknown>(`/contacts/${enc(id)}/segments/${enc(segmentId)}`, { method: 'DELETE' });
}

export function updateContactTopics(id: string, topics: { id: string; subscription: Subscription }[]) {
  return api<unknown>(`/contacts/${enc(id)}/topics`, { method: 'PATCH', body: { topics } });
}

export type ContactProperty = {
  id: string;
  key: string;
  type: 'string' | 'number';
  fallback_value: string | number | null;
  created_at: string;
};

export function listContactProperties() {
  return listAll<ContactProperty>('/contact-properties');
}

export type Segment = { id: string; name: string; created_at: string };

// Without `limit` the API returns every item in one response.
export function listSegments() {
  return api<List<Segment>>('/segments');
}

export function listContactSegments(id: string) {
  return api<List<Segment>>(`/contacts/${enc(id)}/segments`);
}

// Contact counts per segment, in one call.
export function getSegmentCounts() {
  return api<{ totals: { all_contacts?: number }; data?: { id: string; all_contacts?: number }[] }>(
    '/segments/metrics',
    { query: { metrics: ['all_contacts'], dimensions: ['segment'] } },
  );
}

export type Subscription = 'opt_in' | 'opt_out';

export type Topic = {
  id: string;
  name: string;
  description: string | null;
  default_subscription: Subscription;
  visibility?: 'public' | 'private' | string;
  created_at: string;
};

export function listTopics() {
  return listAll<Topic>('/topics');
}

export function listContactTopics(id: string) {
  return api<List<{ id: string; name: string; description: string | null; subscription: Subscription }>>(
    `/contacts/${enc(id)}/topics`,
    { query: { limit: 100 } },
  );
}

export type Suppression = {
  id: string;
  email: string;
  origin: 'bounce' | 'complaint' | 'manual' | string;
  source_id: string | null;
  created_at: string;
};

// By id or by email address.
export function getSuppression(idOrEmail: string) {
  return api<Suppression>(`/suppressions/${enc(idOrEmail)}`);
}

export function listSuppressions(q: { limit?: number; after?: string } = {}) {
  return api<List<Suppression>>('/suppressions', { query: q });
}

export function removeSuppression(id: string) {
  return api<{ id: string; deleted: boolean }>(`/suppressions/${enc(id)}`, { method: 'DELETE' });
}

// ---- Creation

export type Permission = 'full_access' | 'sending_access';

// The token comes back only here, once.
export function createApiKey(body: { name: string; permission: Permission; domain_id?: string }) {
  return api<{ id: string; token: string }>('/api-keys', { method: 'POST', body });
}

// custom_return_path is the only creation option that cannot change later (tracking, TLS and capabilities
// go through PATCH); Resend uses `send` when it is left out.
export function createDomain(body: { name: string; region?: string; custom_return_path?: string }) {
  return api<DomainDetail>('/domains', { method: 'POST', body });
}

// The signing secret comes back only here; Retrieve Webhook returns it too, but the app shows it once.
export function createWebhook(body: { endpoint: string; events: string[] }) {
  return api<{ id: string; signing_secret: string }>('/webhooks', { method: 'POST', body });
}

export function createBroadcast(body: {
  segment_id: string;
  from: string;
  subject: string;
  reply_to?: string;
  html?: string;
  text?: string;
  name?: string;
  topic_id?: string;
  send?: boolean;
  scheduled_at?: string;
}) {
  return api<{ id: string }>('/broadcasts', { method: 'POST', body });
}

// Only drafts can change. A null topic_id takes the broadcast out of its topic.
export type BroadcastPatch = {
  segment_id?: string;
  from?: string;
  subject?: string;
  reply_to?: string | null;
  html?: string;
  text?: string;
  name?: string;
  topic_id?: string | null;
};

export function updateBroadcast(id: string, body: BroadcastPatch) {
  return api<{ id: string }>(`/broadcasts/${enc(id)}`, { method: 'PATCH', body });
}

export function sendBroadcast(id: string, scheduled_at?: string) {
  return api<{ id: string }>(`/broadcasts/${enc(id)}/send`, {
    method: 'POST',
    body: scheduled_at ? { scheduled_at } : {},
  });
}

export function getWebhook(id: string) {
  return api<Webhook & { signing_secret?: string }>(`/webhooks/${enc(id)}`);
}

export function deleteWebhook(id: string, team?: string) {
  return api<unknown>(`/webhooks/${enc(id)}`, { method: 'DELETE', team });
}

// ---- Edits and deletes

export function renameApiKey(id: string, name: string) {
  return api<{ id: string }>(`/api-keys/${enc(id)}`, { method: 'PATCH', body: { name } });
}

export function setWebhookEvents(id: string, body: { events: string[]; endpoint?: string }) {
  return api<{ id: string }>(`/webhooks/${enc(id)}`, { method: 'PATCH', body });
}

export function rotateWebhookSecret(id: string) {
  return api<{ id: string; signing_secret: string }>(`/webhooks/${enc(id)}/signing-secret/rotate`, { method: 'POST' });
}

export function updateDomain(id: string, body: DomainPatch) {
  return api<{ id: string }>(`/domains/${enc(id)}`, { method: 'PATCH', body });
}

export function deleteDomain(id: string) {
  return api<unknown>(`/domains/${enc(id)}`, { method: 'DELETE' });
}

export function createContact(body: {
  email: string;
  first_name?: string;
  last_name?: string;
  segments?: { id: string }[];
}) {
  return api<{ id: string }>('/contacts', { method: 'POST', body });
}

export function deleteContact(id: string) {
  return api<unknown>(`/contacts/${enc(id)}`, { method: 'DELETE' });
}

export function createSegment(name: string) {
  return api<{ id: string; name: string }>('/segments', { method: 'POST', body: { name } });
}

export function renameSegment(id: string, name: string) {
  return api<{ id: string }>(`/segments/${enc(id)}`, { method: 'PATCH', body: { name } });
}

// Contacts stay; they only leave the segment.
export function deleteSegment(id: string) {
  return api<unknown>(`/segments/${enc(id)}`, { method: 'DELETE' });
}

export function updateTopic(id: string, body: { name?: string; description?: string }) {
  return api<{ id: string }>(`/topics/${enc(id)}`, { method: 'PATCH', body });
}

export function deleteTopic(id: string) {
  return api<unknown>(`/topics/${enc(id)}`, { method: 'DELETE' });
}

export function createTopic(body: { name: string; default_subscription: Subscription; description?: string }) {
  return api<{ id: string }>('/topics', { method: 'POST', body });
}

export function addSuppression(email: string, team?: string) {
  return api<{ id: string }>('/suppressions', { method: 'POST', body: { email }, team });
}

// Up to 100 per request (API limit).
export function addSuppressions(emails: string[]) {
  return api<{ data: { id: string }[] }>('/suppressions/batch/add', { method: 'POST', body: { emails } });
}

export function removeSuppressions(ids: string[]) {
  return api<{ data: { id: string; deleted: boolean }[] }>('/suppressions/batch/remove', {
    method: 'POST',
    body: { ids },
  });
}

export function duplicateBroadcast(id: string) {
  return api<{ id: string }>(`/broadcasts/${enc(id)}/duplicate`, { method: 'POST' });
}

export function deleteBroadcast(id: string) {
  return api<unknown>(`/broadcasts/${enc(id)}`, { method: 'DELETE' });
}

export type RecipientEvent = 'delivered' | 'opened' | 'clicked' | 'bounced' | 'complained' | 'unsubscribed' | string;

export type Recipient = {
  id: string;
  contact_id: string | null;
  email: string;
  count?: number;
  clicked_links?: { url: string; clicks: number }[];
};

export function listBroadcastRecipients(id: string, q: { type: RecipientEvent; limit?: number; after?: string }) {
  return api<List<Recipient>>(`/broadcasts/${enc(id)}/recipients`, { query: q });
}

export type ClickedLink = { id: string; url: string; clicks: number; unique_clicks: number };

// Ranked by total clicks; the API caches it for up to 15 min.
export function listBroadcastClickedLinks(id: string, q: { limit?: number; after?: string } = {}) {
  return api<List<ClickedLink>>(`/broadcasts/${enc(id)}/clicked-links`, { query: q });
}

export function publishTemplate(id: string) {
  return api<{ id: string }>(`/templates/${enc(id)}/publish`, { method: 'POST' });
}

export function duplicateTemplate(id: string) {
  return api<{ id: string }>(`/templates/${enc(id)}/duplicate`, { method: 'POST' });
}

export function deleteTemplate(id: string) {
  return api<unknown>(`/templates/${enc(id)}`, { method: 'DELETE' });
}

export function rescheduleEmail(id: string, scheduled_at: string) {
  return api<{ id: string }>(`/emails/${enc(id)}`, { method: 'PATCH', body: { scheduled_at } });
}

export type Attachment = {
  id: string;
  filename: string;
  size: number;
  content_type: string;
  content_disposition?: string;
  download_url: string;
  expires_at?: string;
};

export function listEmailAttachments(id: string) {
  return api<List<Attachment>>(`/emails/${enc(id)}/attachments`);
}

// ---- Automations: event-triggered workflows, edited here as a list of steps (features/flow.ts).

export type AutomationStatus = 'enabled' | 'disabled';

export type AutomationSummary = {
  id: string;
  name: string;
  status: AutomationStatus;
  created_at: string;
  updated_at: string;
};

export type StepType =
  | 'trigger'
  | 'condition'
  | 'delay'
  | 'wait_for_event'
  | 'send_email'
  | 'add_to_segment'
  | 'contact_update'
  | 'contact_delete';

export type AutomationStep = { key: string; type: StepType; config: Record<string, unknown> };

export type ConnectionType = 'default' | 'condition_met' | 'condition_not_met' | 'timeout' | 'event_received';

export type AutomationConnection = { from: string; to: string; type?: ConnectionType };

export type Automation = AutomationSummary & { steps: AutomationStep[]; connections: AutomationConnection[] };

export type RunStatus =
  'running' | 'completed' | 'failed' | 'cancelled' | 'skipped' | 'quota_exceeded' | 'waiting' | 'pending';

export type RunSummary = {
  id: string;
  status: RunStatus;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
};

export type RunStep = {
  key: string;
  type: StepType;
  status: RunStatus;
  started_at: string | null;
  completed_at: string | null;
  output: unknown;
  error: unknown;
  created_at: string;
};

export type Run = RunSummary & { steps: RunStep[] };

export function listAutomations(q: { limit?: number; after?: string; status?: AutomationStatus } = {}) {
  return api<List<AutomationSummary>>('/automations', { query: q });
}

export function getAutomation(id: string) {
  return api<Automation>(`/automations/${enc(id)}`);
}

export type AutomationGraph = { steps: AutomationStep[]; connections: AutomationConnection[] };

// Steps and connections go together; Resend refuses a new graph on an enabled automation.
export function createAutomation(body: { name: string; status?: AutomationStatus } & Partial<AutomationGraph>) {
  return api<{ id: string }>('/automations', { method: 'POST', body });
}

export function updateAutomation(
  id: string,
  body: { name?: string; status?: AutomationStatus } & Partial<AutomationGraph>,
) {
  return api<{ id: string }>(`/automations/${enc(id)}`, { method: 'PATCH', body });
}

// Named events that trigger automations; `schema` maps payload fields to their types.
export type EventDef = {
  id: string;
  name: string;
  schema: Record<string, string> | null;
  created_at: string;
  updated_at: string;
};

export function listEvents(q: { limit?: number; after?: string } = {}) {
  return api<List<EventDef>>('/events', { query: q });
}

export type EventFieldType = 'string' | 'number' | 'boolean' | 'date';

// `schema`: flat field -> type pairs. Update only takes the schema (null clears it); the name is fixed.
export function createEvent(body: { name: string; schema?: Record<string, EventFieldType> }) {
  return api<{ id: string }>('/events', { method: 'POST', body });
}

export function updateEvent(name: string, schema: Record<string, EventFieldType> | null) {
  return api<{ id: string }>(`/events/${enc(name)}`, { method: 'PATCH', body: { schema } });
}

export function deleteEvent(name: string) {
  return api<unknown>(`/events/${enc(name)}`, { method: 'DELETE' });
}

// Fires the event for one contact (by email; Resend creates the contact if needed), starting every
// enabled automation it triggers. The key makes a retry replay the first response instead of running again.
export function sendEvent(body: { event: string; email: string; payload?: Record<string, unknown> }, key: string) {
  return api<{ event: string }>('/events/send', { method: 'POST', body, headers: { 'Idempotency-Key': key } });
}

// Only for running or quota_exceeded runs; emails already sent stay sent.
export function cancelAutomationRun(id: string, runId: string) {
  return api<{ id: string; status: RunStatus }>(`/automations/${enc(id)}/runs/${enc(runId)}/cancel`, {
    method: 'POST',
  });
}

export function stopAutomation(id: string) {
  return api<{ id: string }>(`/automations/${enc(id)}/stop`, { method: 'POST' });
}

export function duplicateAutomation(id: string) {
  return api<{ id: string }>(`/automations/${enc(id)}/duplicate`, { method: 'POST' });
}

export function deleteAutomation(id: string) {
  return api<unknown>(`/automations/${enc(id)}`, { method: 'DELETE' });
}

export function listAutomationRuns(id: string, q: { limit?: number; after?: string; status?: string } = {}) {
  return api<List<RunSummary>>(`/automations/${enc(id)}/runs`, { query: q });
}

export function getAutomationRun(id: string, runId: string) {
  return api<Run>(`/automations/${enc(id)}/runs/${enc(runId)}`);
}

// --- Templates: create and edit ---

// Body of POST /templates and PATCH /templates/{id} (PATCH takes any subset). `text` left out is
// generated from the HTML; an empty string opts out. Up to 50 variables; a variable without a
// fallback must be given a value on every send.
export type TemplateInput = {
  name?: string;
  alias?: string;
  from?: string;
  subject?: string;
  reply_to?: string[];
  html?: string;
  text?: string;
  variables?: { key: string; type: 'string' | 'number'; fallback_value?: string | number }[];
};

export function createTemplate(body: TemplateInput & { name: string; html: string }) {
  return api<{ id: string; object: 'template' }>('/templates', { method: 'POST', body });
}

// `id` is the template id or alias.
export function updateTemplate(id: string, body: TemplateInput) {
  return api<{ id: string; object: 'template' }>(`/templates/${enc(id)}`, { method: 'PATCH', body });
}

// --- Contact properties and imports ---

// POST /contact-properties { key, type, fallback_value } -> { object, id }. `key` is at most 50
// characters of letters, digits and underscores; `type` and `key` cannot change after creation.
export function createContactProperty(body: {
  key: string;
  type: ContactProperty['type'];
  fallback_value?: string | number;
}) {
  return api<{ id: string }>('/contact-properties', { method: 'POST', body });
}

// PATCH /contact-properties/{id}: only the fallback value can change.
export function updateContactProperty(id: string, fallback_value: string | number | null) {
  return api<{ id: string }>(`/contact-properties/${enc(id)}`, { method: 'PATCH', body: { fallback_value } });
}

export function deleteContactProperty(id: string) {
  return api<{ id: string; deleted: boolean }>(`/contact-properties/${enc(id)}`, { method: 'DELETE' });
}

export type ContactImportStatus = 'queued' | 'in_progress' | 'completed' | 'failed';

export type ContactImport = {
  object: 'contact_import';
  id: string;
  status: ContactImportStatus;
  created_at: string;
  completed_at: string | null;
  counts?: { total: number; created: number; updated: number; skipped: number; failed: number } | null;
};

export function listContactImports(q: { limit?: number; after?: string; status?: ContactImportStatus } = {}) {
  return api<List<ContactImport>>('/contacts/imports', { query: q });
}

export function getContactImport(id: string) {
  return api<ContactImport>(`/contacts/imports/${enc(id)}`);
}

// CSV column names for each contact field. `properties` maps a custom property key to its column.
export type ColumnMap = {
  email: string;
  first_name?: string;
  last_name?: string;
  unsubscribed?: string;
  properties?: Record<string, { column: string; type?: 'string' | 'number' | 'boolean' }>;
};

// POST /contacts/imports is multipart/form-data: the CSV goes as `file` (up to 200 MB); column_map,
// segments and topics go as JSON strings. Answers { object, id } and runs in the background.
export function createContactImport(input: {
  file: { uri: string; name: string };
  columnMap: ColumnMap;
  onConflict: 'upsert' | 'skip';
  segments?: { id: string }[];
  topics?: { id: string; subscription: 'opt_in' | 'opt_out' }[];
}) {
  const form = new FormData();
  // Expo's fetch takes a file-system File (it reads its bytes; the part's filename is the file's own name).
  // A React Native { uri, name, type } object fails there with "Unsupported FormDataPart implementation".
  form.append('file', new File(input.file.uri) as unknown as Blob);
  form.append('column_map', JSON.stringify(input.columnMap));
  form.append('on_conflict', input.onConflict);
  if (input.segments?.length) form.append('segments', JSON.stringify(input.segments));
  if (input.topics?.length) form.append('topics', JSON.stringify(input.topics));
  return api<{ id: string }>('/contacts/imports', { method: 'POST', body: form });
}

// --- Domains: settings, claim, Forge ---

// PATCH /domains/:id. Tracking toggles only take effect once `tracking_subdomain` is set and verified;
// the subdomain can be changed later but never removed. At least one capability must stay enabled.
export type DomainTls = 'opportunistic' | 'enforced';
export type DomainPatch = {
  open_tracking?: boolean;
  click_tracking?: boolean;
  tracking_subdomain?: string;
  tls?: DomainTls;
  capabilities?: { sending?: 'enabled' | 'disabled'; receiving?: 'enabled' | 'disabled' };
};

export type DomainClaimStatus =
  'pending' | 'verified' | 'completed' | 'blocked' | 'expired' | 'superseded' | 'canceled' | 'failed';

// A claim moves a domain verified on another team to this one. Starting it creates a placeholder domain
// here (`domain_id`); every later call uses that id. Deleting the placeholder cancels the claim.
export type DomainClaim = {
  object: 'domain_claim';
  id: string;
  name: string;
  status: DomainClaimStatus;
  domain_id: string;
  region: string;
  record: { type: string; name: string; value: string; ttl: string };
  blocked_reason: 'grace_period' | 'recent_owner_activity' | 'pending_scheduled_emails' | string | null;
  failure_reason: string | null;
  created_at: string;
  expires_at: string;
};

export function claimDomain(body: { name: string; region?: string }) {
  return api<DomainClaim>('/domains/claim', { method: 'POST', body });
}

export function getDomainClaim(domainId: string) {
  return api<DomainClaim>(`/domains/${enc(domainId)}/claim`);
}

export function verifyDomainClaim(domainId: string) {
  return api<DomainClaim>(`/domains/${enc(domainId)}/claim/verify`, { method: 'POST' });
}

// Resend Forge: Resend's own sending/receiving infrastructure. Enabling returns the domain with one new
// SPF record of type CNAME (and a new MX value when the domain receives). Calling again returns the
// current state. The return path label is optional (Resend picks a free one) and can't change later.
export function enableForge(id: string, customReturnPath?: string) {
  return api<DomainDetail>(`/domains/${enc(id)}/forge`, {
    method: 'POST',
    body: customReturnPath ? { custom_return_path: customReturnPath } : {},
  });
}

// Checks only the Forge record, so the other records keep their status and sending is never interrupted.
export function verifyForge(id: string) {
  return api<{ id: string }>(`/domains/${enc(id)}/verify`, { method: 'POST', body: { scope: ['forge'] } });
}

// --- Connected apps (OAuth grants) ---

// GET /oauth/grants lists the team's grants, revoked ones included (`revoked_at` is null while active).
// There is no last-used date. DELETE /oauth/grants/:id invalidates every token of that grant; 404 when it
// doesn't exist or was already revoked.
export type OAuthGrant = {
  id: string;
  client_id: string;
  scopes: string[];
  resource: string | null;
  created_at: string;
  revoked_at: string | null;
  revoked_reason: string | null;
  client: { name: string | null; logo_uri: string | null } | null;
};

export function listOAuthGrants() {
  return listAll<OAuthGrant>('/oauth/grants');
}

export function revokeOAuthGrant(id: string) {
  return api<{ object: 'oauth_grant'; id: string; revoked_at: string; revoked_reason: string }>(
    `/oauth/grants/${enc(id)}`,
    { method: 'DELETE' },
  );
}

// --- batch send ---

// POST /emails/batch: up to 100 emails per request, each a full send body except `attachments`
// (not supported in batch). `scheduled_at`, `tags`, `topic_id` and `template` are accepted per email.
// `x-batch-validation: permissive` sends the valid emails and lists the rejected ones in `errors`
// (index into the request array) instead of failing the whole request; the default is `strict`.
// The `Idempotency-Key` covers the whole request: same key and same body within 24 h returns the
// first answer without sending again; same key with a different body is a 409.
export const BATCH_MAX = 100;

export type BatchEmailBody = Omit<SendEmailBody, 'attachments'>;

export type BatchSendResponse = {
  data: { id: string }[];
  errors?: { index: number; message: string }[];
};

export function sendBatch(emails: BatchEmailBody[], idempotencyKey?: string) {
  return api<BatchSendResponse>('/emails/batch', {
    method: 'POST',
    body: emails,
    headers: {
      'x-batch-validation': 'permissive',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
  });
}
