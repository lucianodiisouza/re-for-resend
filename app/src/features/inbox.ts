import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';

import { ApiError, withReq } from '@/api/client';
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
  getThreadEmail,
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
  type Inbox,
  type Thread,
  type ThreadEmail,
  // Labels and agent settings
  deleteLabel,
  getInboxAgent,
  getThread,
  setThreadLabels,
  updateInboxAgent,
  updateLabel,
  type AgentAction,
  type AgentTone,
  type Label,
  type ThreadSummary,
} from '@/api/inboxes';
import { textToHtml } from '@/features/create';
import { capText, htmlToText, MAX_TEXT } from '@/lib/html-text';
import { prefs } from '@/lib/storage';

// Without beta access the Inboxes endpoints answer 403/404: the tab shows the beta screen instead.
export const noAccess = (e: unknown) => e instanceof ApiError && (e.status === 403 || e.status === 404);

export function useInboxes() {
  return useQuery({
    queryKey: ['inboxes'],
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: (n, e) => !noAccess(e) && n < 1,
    queryFn: ({ signal }) => withReq({ signal }, () => listInboxes().then((r) => r.data)),
  });
}

export function useInbox(id: string | undefined) {
  return useQuery({
    queryKey: ['inbox', id],
    enabled: !!id,
    staleTime: 60_000,
    queryFn: ({ signal }) => withReq({ signal }, () => getInbox(id!)),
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
    refetchOnWindowFocus: true,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      withReq({ signal }, () => listThreads(inboxId!, { folders: [folder], limit: 30, after: pageParam })),
    getNextPageParam: (last) => (last.has_more ? last.data.at(-1)?.id : undefined),
  });
}

const threadEmails = (inboxId: string, threadId: string) => ({
  queryKey: ['thread', inboxId, threadId],
  staleTime: 30_000,
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    withReq({ signal }, () => listThreadEmails(inboxId, threadId).then((r) => r.data)),
});

export function useThreadEmails(inboxId: string, threadId: string) {
  return useQuery(threadEmails(inboxId, threadId));
}

// The message a push is about, when the thread's first 100 messages (all the screen lists) do not
// include it. Asked only then, so opening a push costs no extra request in the usual case.
export function useThreadEmailIfMissing(inboxId: string, threadId: string, emailId: string | undefined, listed?: ThreadEmail[]) {
  const missing = !!emailId && !!listed && !listed.some((m) => m.id === emailId);
  return useQuery({
    queryKey: ['thread-email', inboxId, threadId, emailId],
    enabled: missing,
    staleTime: Infinity,
    queryFn: ({ signal }) => withReq({ signal }, () => getThreadEmail(inboxId, threadId, emailId!)),
  });
}

// Starts loading a thread's messages when the finger lands on the row, so the screen usually opens
// with them. Background priority: it never delays what the user is waiting for, and it is skipped
// when the messages are already fresh.
export function usePrefetchThread(inboxId: string | undefined) {
  const qc = useQueryClient();
  return (threadId: string) => {
    if (!inboxId) return;
    const o = threadEmails(inboxId, threadId);
    qc.prefetchQuery({
      ...o,
      queryFn: ({ signal }) =>
        withReq({ signal, priority: 'background' }, () => listThreadEmails(inboxId, threadId).then((r) => r.data)),
    });
  };
}

type ThreadPages = InfiniteData<{ data: Thread[] }, string | undefined>;

type QC = ReturnType<typeof useQueryClient>;

// A thread as the cache knows it: from a folder list or from a search result.
export function cachedThread(qc: QC, inboxId: string, threadId: string): Thread | undefined {
  for (const [, d] of qc.getQueriesData<ThreadPages>({ queryKey: ['threads', inboxId] })) {
    const hit = d?.pages.flatMap((p) => p.data).find((t) => t.id === threadId);
    if (hit) return hit;
  }
  for (const [, d] of qc.getQueriesData<Thread[]>({ queryKey: ['thread-search', inboxId] })) {
    const hit = d?.find((t) => t.id === threadId);
    if (hit) return hit;
  }
  return undefined;
}

// Applies a change to the cached thread lists and search results right away; the server confirms in
// the background.
function patchThread(qc: QC, inboxId: string, threadId: string, patch: Partial<Thread>) {
  const apply = (t: Thread) => (t.id === threadId ? { ...t, ...patch } : t);
  qc.setQueriesData<ThreadPages>(
    { queryKey: ['threads', inboxId] },
    (d) => d && { ...d, pages: d.pages.map((p) => ({ ...p, data: p.data.map(apply) })) },
  );
  qc.setQueriesData<Thread[]>({ queryKey: ['thread-search', inboxId] }, (d) => d?.map(apply));
}

// Moves the inbox's unread count by `delta` in the cache, instead of asking the server again.
function bumpUnread(qc: QC, inboxId: string, delta: number) {
  qc.setQueryData<Inbox[]>(['inboxes'], (d) =>
    d?.map((i) => (i.id === inboxId ? { ...i, unread: Math.max(0, i.unread + delta) } : i)),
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
      if (v.read === undefined) return;
      const before = cachedThread(qc, inboxId, v.threadId);
      patchThread(qc, inboxId, v.threadId, { read: v.read });
      // The unread count moves only when the read state really changed. A thread the cache does not
      // know (opened from a push) leaves the count to the server.
      const delta = before && before.read !== v.read ? (v.read ? -1 : 1) : 0;
      if (delta) bumpUnread(qc, inboxId, delta);
      return { delta };
    },
    onError: (_e, v, ctx) => {
      if (v.read !== undefined) patchThread(qc, inboxId, v.threadId, { read: !v.read });
      if (ctx?.delta) bumpUnread(qc, inboxId, -ctx.delta);
    },
    onSettled: (_r, _e, v, ctx) => {
      // Moving folders changes which list a thread is in (and maybe the count); an unknown thread's
      // read state is settled by the server.
      if (v.folder || (v.read !== undefined && !ctx?.delta)) qc.invalidateQueries({ queryKey: ['inboxes'] });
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
  /<(div|blockquote)[^<>]*(class="gmail_quote|type="cite"|id="divRplyFwdMsg"|id="appendonsend")[\s\S]*$/i;
const QUOTE_TEXT = /\n(On .+ wrote:|Em .+ escreveu:)\s*\n[\s\S]*$/;

// The HTML part is preferred: Gmail's text part marks bold as *word*, which reads as noise here.
// Capped (see lib/html-text), since a thread shows every message's body at once.
export function plainBody(html: string | null, text: string | null): string {
  if (!html)
    return capText(
      tidy(
        (text ?? '')
          .slice(0, MAX_TEXT * 2)
          .replace(/\r\n/g, '\n')
          .replace(QUOTE_TEXT, ''),
      ),
    );
  return capText(tidy(htmlToText(html.replace(QUOTE_HTML, '')))) || plainBody(null, text);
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
    queryFn: ({ signal }) => withReq({ signal }, () => listDrafts(inboxId!).then((r) => r.data)),
  });
}

export function useDraft(inboxId: string | undefined, draftId: string | undefined) {
  return useQuery({
    queryKey: ['draft', inboxId, draftId],
    enabled: !!inboxId && !!draftId,
    staleTime: 0,
    queryFn: ({ signal }) => withReq({ signal }, () => getDraft(inboxId!, draftId!)),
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
    // While the next query runs, the previous results stay instead of a skeleton.
    placeholderData: keepPreviousData,
    // Typed so placeholderData does not take over the inference of the data type.
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      withReq({ signal }, () => searchThreads(inboxId!, { query: q, limit: 30 }).then((r) => r.data)),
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
    queryFn: ({ signal }) => withReq({ signal }, () => listLabels(inboxId!).then((r) => r.data)),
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

// ---- Labels (manage, set on a thread) and agent settings

type LabelRow = Label & { created_at?: string };

// Rewrites the labels of every cached thread (lists and search), e.g. after a rename or a delete.
function mapThreadLabels(qc: QC, inboxId: string, fn: (labels: Label[]) => Label[]) {
  const apply = (t: Thread) => ({ ...t, labels: fn(t.labels ?? []) });
  qc.setQueriesData<ThreadPages>(
    { queryKey: ['threads', inboxId] },
    (d) => d && { ...d, pages: d.pages.map((p) => ({ ...p, data: p.data.map(apply) })) },
  );
  qc.setQueriesData<Thread[]>({ queryKey: ['thread-search', inboxId] }, (d) => d?.map(apply));
}

export function useUpdateLabel(inboxId: string) {
  const qc = useQueryClient();
  return useMutation({
    meta: {
      event: 'inbox_label_updated',
      props: (v: { name?: string; color?: string }) => ({ renamed: !!v.name, recolored: !!v.color }),
    },
    mutationFn: ({ labelId, ...body }: { labelId: string; name?: string; color?: string }) =>
      updateLabel(inboxId, labelId, body),
    onSuccess: (_r, { labelId, ...patch }) => {
      const set = (l: Label) => (l.id === labelId ? { ...l, ...patch } : l);
      qc.setQueryData<LabelRow[]>(['labels', inboxId], (d) => d?.map(set));
      mapThreadLabels(qc, inboxId, (ls) => ls.map(set));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['labels', inboxId] }),
  });
}

export function useDeleteLabel(inboxId: string) {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'inbox_label_deleted' },
    mutationFn: (labelId: string) => deleteLabel(inboxId, labelId),
    // The API takes the label off every thread too.
    onSuccess: (_r, labelId) => {
      qc.setQueryData<LabelRow[]>(['labels', inboxId], (d) => d?.filter((l) => l.id !== labelId));
      mapThreadLabels(qc, inboxId, (ls) => ls.filter((l) => l.id !== labelId));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['labels', inboxId] }),
  });
}

// Replaces the thread's whole label set in one call (Set Thread Labels). Each tap sends the full set,
// and calls for the same thread run one after another, so the last tap always wins.
export function useSetThreadLabels(inboxId: string, threadId: string) {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'inbox_labels_set', props: (v: { ids: string[] }) => ({ count: v.ids.length }) },
    scope: { id: `thread-labels.${threadId}` },
    mutationFn: ({ ids }: { ids: string[] }) => setThreadLabels(inboxId, threadId, ids),
    onMutate: ({ ids }) => {
      const before = cachedThread(qc, inboxId, threadId)?.labels;
      const known = qc.getQueryData<LabelRow[]>(['labels', inboxId]) ?? [];
      const next = ids.map((id) => known.find((l) => l.id === id)).filter((l): l is LabelRow => !!l);
      patchThread(qc, inboxId, threadId, { labels: next.map(({ id, name, color }) => ({ id, name, color })) });
      return { before };
    },
    onSuccess: (r) => {
      patchThread(qc, inboxId, threadId, { labels: r.data });
      qc.setQueryData<ThreadSummary>(['thread-summary', inboxId, threadId], (d) => d && { ...d, labels: r.data });
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.before) patchThread(qc, inboxId, threadId, { labels: ctx.before });
    },
  });
}

// A thread the lists don't know (opened from a push or a link): its summary, so its labels are known
// before they are replaced.
export function useThreadSummary(inboxId: string, threadId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['thread-summary', inboxId, threadId],
    enabled,
    staleTime: 30_000,
    queryFn: ({ signal }) => withReq({ signal }, () => getThread(inboxId, threadId)),
  });
}

export function useInboxAgent(inboxId: string | undefined) {
  return useQuery({
    queryKey: ['inbox-agent', inboxId],
    enabled: !!inboxId,
    staleTime: 60_000,
    queryFn: ({ signal }) => withReq({ signal }, () => getInboxAgent(inboxId!)),
  });
}

export function useUpdateInboxAgent(inboxId: string) {
  const qc = useQueryClient();
  return useMutation({
    meta: {
      event: 'inbox_agent_updated',
      props: (v: { tone?: AgentTone | null; actions?: AgentAction[] }) => ({
        tone: v.tone ?? undefined,
        actions: v.actions?.length,
      }),
    },
    mutationFn: (body: { instructions?: string | null; tone?: AgentTone | null; actions?: AgentAction[] }) =>
      updateInboxAgent(inboxId, body),
    onSettled: () => qc.invalidateQueries({ queryKey: ['inbox-agent', inboxId] }),
  });
}
