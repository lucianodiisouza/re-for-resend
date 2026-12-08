import { api } from './client';
import { listAll } from './resend';

// Inboxes is a private beta at Resend and the response shape may change before GA. Everything that
// touches the Inboxes API goes through this file so a change there stays contained.

export type Inbox = {
  id: string;
  name: string | null;
  email_address: string;
  from_name: string | null;
  unread: number;
  last_received: string | null;
  created_at: string;
  drafts?: number;
  domain_id?: string;
  // Set when the inbox was created with forwarding: mail sent here lands in the inbox without an MX record.
  receiving_address?: string | null;
};

export type Folder = 'inbox' | 'archive' | 'spam' | 'trash' | 'sent';

export type Label = { id: string; name: string; color: string };

export type Thread = {
  id: string;
  subject: string | null;
  from: string | null;
  to: string[];
  cc: string[];
  labels: Label[];
  email_count: number;
  has_attachment: boolean;
  has_draft: boolean;
  read: boolean;
  received_at: string;
  folder: Folder;
};

export type ThreadEmail = {
  id: string;
  direction: 'inbound' | 'outbound';
  from: string;
  to: string[];
  cc: string[];
  reply_to: string[];
  subject: string | null;
  html: string | null;
  text: string | null;
  attachments?: { id: string; filename: string; size: number }[];
  read: boolean;
  received_at: string;
};

type List<T> = { object: 'list'; has_more: boolean; data: T[] };

const enc = encodeURIComponent;

export function listInboxes() {
  return listAll<Inbox>('/inboxes');
}

export function getInbox(inboxId: string) {
  return api<Inbox>(`/inboxes/${enc(inboxId)}`);
}

export function createInbox(body: { email_address: string; name?: string; from_name?: string; forwarding?: boolean }) {
  return api<{ id: string }>('/inboxes', { method: 'POST', body });
}

export function updateInbox(inboxId: string, body: { name?: string; from_name?: string }) {
  return api<{ id: string }>(`/inboxes/${enc(inboxId)}`, { method: 'PATCH', body });
}

export function deleteInbox(inboxId: string) {
  return api<{ id: string; deleted: boolean }>(`/inboxes/${enc(inboxId)}`, { method: 'DELETE' });
}

export function listThreads(inboxId: string, q: { folders?: Folder[]; limit?: number; after?: string } = {}) {
  return api<List<Thread>>(`/inboxes/${enc(inboxId)}/threads`, { query: q });
}

export function listThreadEmails(inboxId: string, threadId: string) {
  return api<List<ThreadEmail>>(`/inboxes/${enc(inboxId)}/threads/${enc(threadId)}/emails`, { query: { limit: 100 } });
}

// One message of a thread. The thread screen lists up to 100; this fetches the one a push points at
// when the thread is longer than that.
export function getThreadEmail(inboxId: string, threadId: string, emailId: string) {
  return api<ThreadEmail>(`/inboxes/${enc(inboxId)}/threads/${enc(threadId)}/emails/${enc(emailId)}`);
}

export function updateThread(inboxId: string, threadId: string, body: { read?: boolean; folder?: Folder }) {
  return api<{ id: string; read: boolean; folder: Folder }>(`/inboxes/${enc(inboxId)}/threads/${enc(threadId)}`, {
    method: 'PATCH',
    body,
  });
}

export function replyToEmail(
  inboxId: string,
  threadId: string,
  emailId: string,
  body: { text: string; reply_all?: boolean },
  team?: string,
) {
  return api<{ id: string }>(`/inboxes/${enc(inboxId)}/threads/${enc(threadId)}/emails/${enc(emailId)}/reply`, {
    method: 'POST',
    body,
    team,
  });
}

export type Draft = {
  id: string;
  type?: 'standalone' | 'reply' | string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string | null;
  snippet?: string | null;
  html?: string | null;
  text?: string | null;
  thread_id: string | null;
  reply_to_email_id: string | null;
  updated_at: string;
};

type DraftBody = { to?: string[]; cc?: string[]; subject?: string | null; text?: string | null; html?: string | null };

export function listDrafts(inboxId: string) {
  return api<List<Draft>>(`/inboxes/${enc(inboxId)}/drafts`, { query: { limit: 100 } });
}

export function getDraft(inboxId: string, draftId: string) {
  return api<Draft>(`/inboxes/${enc(inboxId)}/drafts/${enc(draftId)}`);
}

export function createDraft(inboxId: string, body: DraftBody) {
  return api<{ id: string }>(`/inboxes/${enc(inboxId)}/drafts`, { method: 'POST', body });
}

export function updateDraft(inboxId: string, draftId: string, body: DraftBody) {
  return api<{ id: string }>(`/inboxes/${enc(inboxId)}/drafts/${enc(draftId)}`, { method: 'PATCH', body });
}

export function sendDraft(inboxId: string, draftId: string) {
  return api<{ id: string }>(`/inboxes/${enc(inboxId)}/drafts/${enc(draftId)}/send`, { method: 'POST' });
}

export function deleteDraft(inboxId: string, draftId: string) {
  return api<unknown>(`/inboxes/${enc(inboxId)}/drafts/${enc(draftId)}`, { method: 'DELETE' });
}

export function forwardEmail(
  inboxId: string,
  threadId: string,
  emailId: string,
  body: { to: string[]; text?: string; html?: string },
) {
  return api<{ id: string }>(`/inboxes/${enc(inboxId)}/threads/${enc(threadId)}/emails/${enc(emailId)}/forward`, {
    method: 'POST',
    body,
  });
}

export function searchThreads(inboxId: string, q: { query: string; folders?: Folder[]; limit?: number }) {
  return api<List<Thread>>(`/inboxes/${enc(inboxId)}/threads/search`, { query: q });
}

export function trashThread(inboxId: string, threadId: string) {
  return api<unknown>(`/inboxes/${enc(inboxId)}/threads/${enc(threadId)}`, { method: 'DELETE' });
}

export function listLabels(inboxId: string) {
  return api<{ data: (Label & { created_at?: string })[] }>(`/inboxes/${enc(inboxId)}/labels`);
}

export function createLabel(inboxId: string, body: { name: string; color?: string }) {
  return api<{ id: string }>(`/inboxes/${enc(inboxId)}/labels`, { method: 'POST', body });
}

export function addThreadLabels(inboxId: string, threadId: string, labels: string[]) {
  return api<{ data: Label[] }>(`/inboxes/${enc(inboxId)}/threads/${enc(threadId)}/labels`, {
    method: 'POST',
    body: { labels },
  });
}

export function removeThreadLabel(inboxId: string, threadId: string, labelId: string) {
  return api<{ data: Label[] }>(`/inboxes/${enc(inboxId)}/threads/${enc(threadId)}/labels/${enc(labelId)}`, {
    method: 'DELETE',
  });
}

// --- Labels and agent settings ---
// Checked against the reference pages on 2026-12-08: Update Label, Delete Label, Set Thread Labels,
// Retrieve/Update Agent Settings. There is no REST endpoint to assign a thread or to list a thread's
// events: assignment exists only on the dashboard, by the inbox agent and in webhooks.

// PATCH /inboxes/:inbox/labels/:label · omitted fields keep their value · 422 on a duplicate name.
export function updateLabel(inboxId: string, labelId: string, body: { name?: string; color?: string }) {
  return api<{ object: 'inbox_label'; id: string }>(`/inboxes/${enc(inboxId)}/labels/${enc(labelId)}`, {
    method: 'PATCH',
    body,
  });
}

// DELETE /inboxes/:inbox/labels/:label · also takes the label off every thread that has it.
export function deleteLabel(inboxId: string, labelId: string) {
  return api<{ object: 'inbox_label'; id: string; deleted: boolean }>(
    `/inboxes/${enc(inboxId)}/labels/${enc(labelId)}`,
    { method: 'DELETE' },
  );
}

// PUT /inboxes/:inbox/threads/:thread/labels · the thread ends up with exactly these labels, atomically.
// An empty array clears them; an unknown id answers 404 and changes nothing.
export function setThreadLabels(inboxId: string, threadId: string, labels: string[]) {
  return api<{ object: 'list'; data: Label[] }>(`/inboxes/${enc(inboxId)}/threads/${enc(threadId)}/labels`, {
    method: 'PUT',
    body: { labels },
  });
}

// GET /inboxes/:inbox/threads/:thread · the summary only (no messages, no counts).
export type ThreadSummary = {
  object: 'inbox_thread';
  id: string;
  subject: string | null;
  folder: Folder;
  labels: Label[];
  read: boolean;
};

export function getThread(inboxId: string, threadId: string) {
  return api<ThreadSummary>(`/inboxes/${enc(inboxId)}/threads/${enc(threadId)}`);
}

export const AGENT_TONES = [
  'concise_professional',
  'concise_casual',
  'expanded_professional',
  'expanded_casual',
] as const;
export type AgentTone = (typeof AGENT_TONES)[number];

export const AGENT_ACTIONS = [
  'draft_reply',
  'forward_thread',
  'add_labels',
  'assign_thread',
  'mark_as_spam',
  'archive',
  'move_to_trash',
] as const;
export type AgentAction = (typeof AGENT_ACTIONS)[number];

// The built-in agent runs once the inbox has instructions and at least one action. It never sends:
// replies and forwards are saved as drafts.
export type InboxAgent = {
  object: 'inbox_agent';
  instructions: string | null;
  tone: AgentTone | null;
  actions: AgentAction[];
};

export function getInboxAgent(inboxId: string) {
  return api<InboxAgent>(`/inboxes/${enc(inboxId)}/agent`);
}

// At least one field. `actions` replaces the whole set; null clears instructions or tone.
export function updateInboxAgent(
  inboxId: string,
  body: { instructions?: string | null; tone?: AgentTone | null; actions?: AgentAction[] },
) {
  return api<{ object: 'inbox_agent'; id: string }>(`/inboxes/${enc(inboxId)}/agent`, { method: 'PATCH', body });
}
