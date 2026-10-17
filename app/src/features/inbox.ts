import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';

import { ApiError } from '@/api/client';
import {
  addThreadLabels,
  createDraft,
  createInbox,
  createLabel,
  deleteInbox,
  deleteDraft,
  forwardEmail,
  getDraft,
  getInbox,
  listDrafts,
  listInboxes,
  listLabels,
  listThreadEmails,
  listThreads,
  removeThreadLabel,
  replyToEmail,
  searchThreads,
  sendDraft,
  trashThread,
  updateDraft,
  updateInbox,
  updateThread,
  type Folder,
  type Thread,
} from '@/api/inboxes';
import { textToHtml } from '@/features/create';
import { prefs } from '@/lib/storage';

// Without beta access the Inboxes endpoints answer 403/404: the tab shows the beta screen instead.
export const noAccess = (e: unknown) => e instanceof ApiError && (e.status === 403 || e.status === 404);

export function useInboxes() {
  return useQuery({
    queryKey: ['inboxes'],
    staleTime: 60_000,
    retry: (n, e) => !noAccess(e) && n < 1,
    queryFn: () => listInboxes().then((r) => r.data),
  });
}

export function useInbox(id: string | undefined) {
  return useQuery({
    queryKey: ['inbox', id],
    enabled: !!id,
    staleTime: 60_000,
    queryFn: () => getInbox(id!),
  });
}

export function useCreateInbox() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'inbox_created', props: (v: { forwarding?: boolean }) => ({ forwarding: !!v.forwarding }) },
    mutationFn: createInbox,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['inboxes'] }),
  });
}

export function useUpdateInbox() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'inbox_updated' },
    mutationFn: (v: { id: string; name?: string; from_name?: string }) =>
      updateInbox(v.id, { name: v.name, from_name: v.from_name }),
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: ['inboxes'] });
      qc.invalidateQueries({ queryKey: ['inbox', v.id] });
    },
  });
}

export function useDeleteInbox() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'inbox_deleted' },
    mutationFn: (id: string) => deleteInbox(id),
    onSuccess: (_r, id) => {
      if (savedInbox() === id) prefs.set(KEY, '');
      qc.invalidateQueries({ queryKey: ['inboxes'] });
    },
  });
}

const KEY = 'inbox.selected';
export const savedInbox = () => prefs.get(KEY);
export const saveInbox = (id: string) => prefs.set(KEY, id);

export function useThreads(inboxId: string | undefined, folder: Folder) {
  return useInfiniteQuery({
    queryKey: ['threads', inboxId, folder],
    enabled: !!inboxId,
    staleTime: 30_000,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => listThreads(inboxId!, { folders: [folder], limit: 30, after: pageParam }),
    getNextPageParam: (last) => (last.has_more ? last.data.at(-1)?.id : undefined),
  });
}

export function useThreadEmails(inboxId: string, threadId: string) {
  return useQuery({
    queryKey: ['thread', inboxId, threadId],
    staleTime: 30_000,
    queryFn: () => listThreadEmails(inboxId, threadId).then((r) => r.data),
  });
}

type ThreadPages = InfiniteData<{ data: Thread[] }, string | undefined>;

// Applies a change to the cached thread lists right away; the server confirms in the background.
function patchThread(qc: ReturnType<typeof useQueryClient>, inboxId: string, threadId: string, patch: Partial<Thread>) {
  qc.setQueriesData<ThreadPages>(
    { queryKey: ['threads', inboxId] },
    (d) =>
      d && {
        ...d,
        pages: d.pages.map((p) => ({ ...p, data: p.data.map((t) => (t.id === threadId ? { ...t, ...patch } : t)) })),
      },
  );
}

export function useUpdateThread(inboxId: string) {
  const qc = useQueryClient();
  return useMutation({
    meta: {
      event: 'thread_updated',
      props: (v: { read?: boolean; folder?: string }) => ({ read: v.read, folder: v.folder }),
    },
    mutationFn: (v: { threadId: string; read?: boolean; folder?: Folder }) =>
      updateThread(inboxId, v.threadId, { read: v.read, folder: v.folder }),
    onMutate: (v) => {
      if (v.read !== undefined) patchThread(qc, inboxId, v.threadId, { read: v.read });
    },
    onSettled: (_r, _e, v) => {
      qc.invalidateQueries({ queryKey: ['inboxes'] });
      if (v.folder) qc.invalidateQueries({ queryKey: ['threads', inboxId] });
    },
  });
}

export function useReply(inboxId: string, threadId: string) {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'inbox_reply_sent' },
    mutationFn: (v: { emailId: string; text: string }) => replyToEmail(inboxId, threadId, v.emailId, { text: v.text }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['thread', inboxId, threadId] });
      qc.invalidateQueries({ queryKey: ['threads', inboxId] });
    },
  });
}

// "Ada Lovelace <ada@example.org>" → { name: 'Ada Lovelace', address: 'ada@example.org' }
export function parseAddress(s: string | null | undefined) {
  const m = (s ?? '').match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m) return { name: m[1] || m[2], address: m[2] };
  return { name: s ?? '', address: s ?? '' };
}

export function toneIndex(key: string, n: number) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return Math.abs(h) % n;
}

// Quoted history that clients append below a reply: Gmail, Apple Mail and Outlook markers. Everything
// from the marker on is dropped, since the earlier messages are already in the thread.
const QUOTE_HTML =
  /<(div|blockquote)[^>]*(class="gmail_quote|type="cite"|id="divRplyFwdMsg"|id="appendonsend")[\s\S]*$/i;
const QUOTE_TEXT = /\n(On .+ wrote:|Em .+ escreveu:)\s*\n[\s\S]*$/;

// The HTML part is preferred: Gmail's text part marks bold as *word*, which reads as noise here.
export function plainBody(html: string | null, text: string | null): string {
  if (!html) return tidy((text ?? '').replace(/\r\n/g, '\n').replace(QUOTE_TEXT, ''));
  const out = html
    .replace(QUOTE_HTML, '')
    // Whitespace in HTML source is not content: only tags break lines.
    .replace(/\s+/g, ' ')
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"');
  return tidy(out) || plainBody(null, text);
}

const tidy = (s: string) =>
  s
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

// ---- Drafts, compose, forward, search, labels

export function useDrafts(inboxId: string | undefined) {
  return useQuery({
    queryKey: ['drafts', inboxId],
    enabled: !!inboxId,
    staleTime: 30_000,
    queryFn: () => listDrafts(inboxId!).then((r) => r.data),
  });
}

export function useDraft(inboxId: string | undefined, draftId: string | undefined) {
  return useQuery({
    queryKey: ['draft', inboxId, draftId],
    enabled: !!inboxId && !!draftId,
    staleTime: 0,
    queryFn: () => getDraft(inboxId!, draftId!),
  });
}

type DraftInput = { to: string[]; subject: string; text: string };

// Saves (creating it the first time) and returns the draft id, so "save" and "send" share one path.
async function saveDraft(inboxId: string, draftId: string | undefined, d: DraftInput) {
  const body = { to: d.to, subject: d.subject || null, text: d.text || null, html: d.text ? textToHtml(d.text) : null };
  if (draftId) {
    await updateDraft(inboxId, draftId, body);
    return draftId;
  }
  return (await createDraft(inboxId, body)).id;
}

export function useSaveDraft(inboxId: string) {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'inbox_draft_saved', props: (v: { draftId?: string }) => ({ existing: !!v.draftId }) },
    mutationFn: ({ draftId, ...d }: DraftInput & { draftId?: string }) => saveDraft(inboxId, draftId, d),
    onSettled: () => qc.invalidateQueries({ queryKey: ['drafts', inboxId] }),
  });
}

export function useSendNew(inboxId: string) {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'inbox_email_sent', props: (v: { to: string[] }) => ({ recipients: v.to.length }) },
    mutationFn: async ({ draftId, ...d }: DraftInput & { draftId?: string }) =>
      sendDraft(inboxId, await saveDraft(inboxId, draftId, d)),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['drafts', inboxId] });
      qc.invalidateQueries({ queryKey: ['threads', inboxId] });
    },
  });
}

export function useDeleteDraft(inboxId: string) {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'inbox_draft_deleted' },
    mutationFn: (draftId: string) => deleteDraft(inboxId, draftId),
    onSettled: () => qc.invalidateQueries({ queryKey: ['drafts', inboxId] }),
  });
}

export function useForward(inboxId: string, threadId: string) {
  const qc = useQueryClient();
  return useMutation({
    meta: {
      event: 'inbox_forwarded',
      props: (v: { to: string[]; text: string }) => ({ recipients: v.to.length, note: !!v.text }),
    },
    mutationFn: ({ emailId, to, text }: { emailId: string; to: string[]; text: string }) =>
      forwardEmail(inboxId, threadId, emailId, { to, ...(text ? { text, html: textToHtml(text) } : {}) }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['thread', inboxId, threadId] }),
  });
}

// Server-side search over the whole inbox (subject, body, people), unlike the client-side list filters.
export function useSearchThreads(inboxId: string | undefined, query: string) {
  const q = query.trim();
  return useQuery({
    queryKey: ['thread-search', inboxId, q],
    enabled: !!inboxId && q.length >= 2,
    staleTime: 30_000,
    queryFn: () => searchThreads(inboxId!, { query: q, limit: 30 }).then((r) => r.data),
  });
}

export function useTrashThread(inboxId: string) {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'thread_trashed' },
    mutationFn: (threadId: string) => trashThread(inboxId, threadId),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['threads', inboxId] });
      qc.invalidateQueries({ queryKey: ['inboxes'] });
    },
  });
}

export function useLabels(inboxId: string | undefined) {
  return useQuery({
    queryKey: ['labels', inboxId],
    enabled: !!inboxId,
    staleTime: 5 * 60_000,
    queryFn: () => listLabels(inboxId!).then((r) => r.data),
  });
}

export function useCreateLabel(inboxId: string) {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'inbox_label_created' },
    mutationFn: (body: { name: string; color?: string }) => createLabel(inboxId, body),
    onSettled: () => qc.invalidateQueries({ queryKey: ['labels', inboxId] }),
  });
}

export function useToggleLabel(inboxId: string, threadId: string) {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'inbox_label_toggled', props: (v: { on: boolean }) => ({ on: v.on }) },
    mutationFn: ({ labelId, on }: { labelId: string; on: boolean }) =>
      on ? addThreadLabels(inboxId, threadId, [labelId]) : removeThreadLabel(inboxId, threadId, labelId),
    onSettled: () => qc.invalidateQueries({ queryKey: ['threads', inboxId] }),
  });
}
