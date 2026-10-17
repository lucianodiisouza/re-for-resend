import { api } from './client';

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
  return api<List<Inbox>>('/inboxes');
}

export function listThreads(inboxId: string, q: { folders?: Folder[]; limit?: number; after?: string } = {}) {
  return api<List<Thread>>(`/inboxes/${enc(inboxId)}/threads`, { query: q });
}

export function listThreadEmails(inboxId: string, threadId: string) {
  return api<List<ThreadEmail>>(`/inboxes/${enc(inboxId)}/threads/${enc(threadId)}/emails`, { query: { limit: 100 } });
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
) {
  return api<{ id: string }>(`/inboxes/${enc(inboxId)}/threads/${enc(threadId)}/emails/${enc(emailId)}/reply`, {
    method: 'POST',
    body,
  });
}
