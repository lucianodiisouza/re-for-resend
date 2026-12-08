import { ApiError, withReq } from '@/api/client';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';

import {
  cancelBroadcast,
  getBroadcast,
  getContact,
  getSuppression,
  getSegmentCounts,
  getTemplate,
  listBroadcasts,
  listContacts,
  listContactSegments,
  listContactTopics,
  listSegments,
  listSuppressions,
  listTemplates,
  listTopics,
  removeSuppression,
  removeSuppressions,
  addSuppressions,
  updateContact,
  addContactToSegment,
  listContactProperties,
  removeContactFromSegment,
  updateContactTopics,
  type BroadcastStatus,
  type ContactDetail,
  type ContactPatch,
  type Segment,
  type Subscription,
  type Contact,
  type Suppression,
} from '@/api/resend';
import { parseApiDate } from '@/features/emails';
import { formatAgo, formatDay } from '@/lib/format';
import type { Palette } from '@/theme/tokens';

// Envio (broadcasts, templates) and Audiência (contacts, segments, topics, suppressions) in Mais.

type Page<T> = { has_more: boolean; data: T[] };

// Cursor pagination is the same everywhere: the next page starts after the last id. Back in the foreground,
// the list on the screen in front refreshes its first page once stale; lists on screens behind it don't.
export function useCursorList<T extends { id: string }>(key: unknown[], fetch: (after?: string) => Promise<Page<T>>) {
  const focused = useIsFocused();
  const q = useInfiniteQuery({
    queryKey: key,
    staleTime: 60_000,
    refetchOnWindowFocus: focused,
    // Switching a server-side filter (segment, status) keeps the current rows until the new ones arrive.
    placeholderData: keepPreviousData,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => withReq({ signal }, () => fetch(pageParam)),
    getNextPageParam: (last) => (last.has_more ? last.data.at(-1)?.id : undefined),
  });
  const items = (q.data?.pages ?? []).flatMap((p) => p.data);
  const loadMore = () => {
    if (q.hasNextPage && !q.isFetchingNextPage) q.fetchNextPage();
  };
  return { ...q, items, loadMore };
}

// ---- Broadcasts

export type BroadcastFilter = 'all' | 'sending' | 'scheduled' | 'sent' | 'draft';

export function broadcastGroup(s: BroadcastStatus): Exclude<BroadcastFilter, 'all'> | 'canceled' {
  if (s === 'sending' || s === 'queued') return 'sending';
  if (s === 'scheduled') return 'scheduled';
  if (s === 'sent') return 'sent';
  if (s === 'canceled') return 'canceled';
  return 'draft';
}

export function broadcastColors(t: Palette, s: BroadcastStatus) {
  const g = broadcastGroup(s);
  if (g === 'sending') return { fg: t.info, bg: t.infoBg };
  if (g === 'sent') return { fg: t.ok, bg: t.okBg };
  return { fg: t.neutral, bg: t.fill };
}

export function useBroadcasts() {
  return useCursorList(['broadcasts'], (after) => listBroadcasts({ limit: 50, after }));
}

export function useBroadcast(id: string | undefined) {
  return useQuery({
    queryKey: ['broadcast', id],
    enabled: !!id,
    staleTime: 30_000,
    queryFn: ({ signal }) => withReq({ signal }, () => getBroadcast(id!)),
    // A broadcast in flight changes status on its own: check again while it sends.
    refetchInterval: (q) => (q.state.data && broadcastGroup(q.state.data.status) === 'sending' ? 15_000 : false),
  });
}

export function useCancelBroadcast() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'broadcast_canceled' },
    mutationFn: (id: string) => cancelBroadcast(id),
    onSettled: (_r, _e, id) => {
      qc.invalidateQueries({ queryKey: ['broadcast', id] });
      qc.invalidateQueries({ queryKey: ['broadcasts'] });
    },
  });
}

// ---- Templates

export type TemplateFilter = 'all' | 'published' | 'draft';

export function useTemplates() {
  return useCursorList(['templates'], (after) => listTemplates({ limit: 100, after }));
}

export function useTemplate(id: string | undefined) {
  return useQuery({
    queryKey: ['template', id],
    enabled: !!id,
    staleTime: 60_000,
    queryFn: ({ signal }) => withReq({ signal }, () => getTemplate(id!)),
  });
}

// "editado há 3 h" within a day, then "editado em 3 de out.".
export function editedLabel(tr: (k: string, o?: Record<string, unknown>) => string, iso: string) {
  const ms = parseApiDate(iso);
  return Date.now() - ms < 86_400_000
    ? tr('templates.editedAgo', { when: formatAgo(ms) })
    : tr('templates.editedOn', { when: formatDay(ms) });
}

// ---- Segments and topics

export function useSegments() {
  return useQuery({
    queryKey: ['segments'],
    staleTime: 5 * 60_000,
    queryFn: ({ signal }) => withReq({ signal }, () => listSegments().then((r) => r.data)),
  });
}

// Documented, but answers 404 on some accounts: then counts are simply not shown, and not retried.
export function useSegmentCounts() {
  return useQuery({
    queryKey: ['segment-counts'],
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: ({ signal }) =>
      withReq({ signal }, async () => {
        const r = await getSegmentCounts();
        const by: Record<string, number> = {};
        for (const d of r.data ?? []) by[d.id] = d.all_contacts ?? 0;
        return { total: r.totals.all_contacts ?? null, by };
      }),
  });
}

export function useTopics() {
  return useQuery({
    queryKey: ['topics'],
    staleTime: 5 * 60_000,
    queryFn: ({ signal }) => withReq({ signal }, () => listTopics().then((r) => r.data)),
  });
}

// ---- Contacts

export function contactName(c: Pick<Contact, 'first_name' | 'last_name'>) {
  return [c.first_name, c.last_name].filter(Boolean).join(' ').trim();
}

export function useContacts(segmentId?: string) {
  return useCursorList(['contacts', segmentId ?? 'all'], (after) =>
    listContacts({ limit: 100, after, segment_id: segmentId }),
  );
}

export function useContact(id: string | undefined) {
  return useQuery({
    queryKey: ['contact', id],
    enabled: !!id,
    staleTime: 60_000,
    queryFn: ({ signal }) => withReq({ signal }, () => getContact(id!)),
  });
}

export function useContactSegments(id: string | undefined) {
  return useQuery({
    queryKey: ['contact', id, 'segments'],
    enabled: !!id,
    staleTime: 60_000,
    queryFn: ({ signal }) => withReq({ signal }, () => listContactSegments(id!).then((r) => r.data)),
  });
}

export function useContactTopics(id: string | undefined) {
  return useQuery({
    queryKey: ['contact', id, 'topics'],
    enabled: !!id,
    staleTime: 60_000,
    queryFn: ({ signal }) => withReq({ signal }, () => listContactTopics(id!).then((r) => r.data)),
  });
}

export function useSetUnsubscribed() {
  const qc = useQueryClient();
  return useMutation({
    meta: {
      event: 'contact_unsubscribed_changed',
      props: (v: { unsubscribed: boolean }) => ({ unsubscribed: v.unsubscribed }),
    },
    mutationFn: ({ id, unsubscribed }: { id: string; unsubscribed: boolean }) => updateContact(id, { unsubscribed }),
    onSuccess: (_r, { id, unsubscribed }) => {
      qc.setQueryData<Contact>(['contact', id], (c) => (c ? { ...c, unsubscribed } : c));
      qc.setQueriesData<InfiniteData<Page<Contact>>>({ queryKey: ['contacts'] }, (d) =>
        d
          ? {
              ...d,
              pages: d.pages.map((p) => ({
                ...p,
                data: p.data.map((c) => (c.id === id ? { ...c, unsubscribed } : c)),
              })),
            }
          : d,
      );
    },
  });
}

// Custom contact property definitions (key, type, fallback), for the edit form.
export function useContactProperties() {
  return useQuery({
    queryKey: ['contact-properties'],
    staleTime: 5 * 60_000,
    queryFn: ({ signal }) => withReq({ signal }, () => listContactProperties().then((r) => r.data)),
  });
}

function patchContactLists(qc: ReturnType<typeof useQueryClient>, id: string, patch: Partial<Contact>) {
  qc.setQueriesData<InfiniteData<Page<Contact>>>({ queryKey: ['contacts'] }, (d) =>
    d
      ? {
          ...d,
          pages: d.pages.map((p) => ({ ...p, data: p.data.map((c) => (c.id === id ? { ...c, ...patch } : c)) })),
        }
      : d,
  );
}

export function useUpdateContact() {
  const qc = useQueryClient();
  return useMutation({
    meta: {
      event: 'contact_updated',
      props: (v: { body: ContactPatch }) => ({ properties: Object.keys(v.body.properties ?? {}).length }),
    },
    mutationFn: ({ id, body }: { id: string; body: ContactPatch }) => updateContact(id, body),
    onSuccess: (_r, { id, body }) => {
      if (!('first_name' in body)) return;
      const names = { first_name: body.first_name ?? null, last_name: body.last_name ?? null };
      patchContactLists(qc, id, names);
      qc.setQueryData<ContactDetail>(['contact', id], (c) => (c ? { ...c, ...names } : c));
    },
    onSettled: (_r, _e, { id }) => qc.invalidateQueries({ queryKey: ['contact', id], exact: true }),
  });
}

// Adds or removes the contact from one segment; the membership list updates at once.
export function useToggleContactSegment() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'contact_segment_changed', props: (v: { add: boolean }) => ({ add: v.add }) },
    mutationFn: ({ id, segment, add }: { id: string; segment: Segment; add: boolean }) =>
      add ? addContactToSegment(id, segment.id) : removeContactFromSegment(id, segment.id),
    onMutate: ({ id, segment, add }) => {
      const key = ['contact', id, 'segments'];
      const before = qc.getQueryData<Segment[]>(key);
      qc.setQueryData<Segment[]>(key, (l = []) =>
        add ? [...l.filter((s) => s.id !== segment.id), segment] : l.filter((s) => s.id !== segment.id),
      );
      return { before };
    },
    onError: (_e, { id }, ctx) => qc.setQueryData(['contact', id, 'segments'], ctx?.before),
    onSettled: (_r, _e, { id }) => {
      qc.invalidateQueries({ queryKey: ['contact', id, 'segments'] });
      qc.invalidateQueries({ queryKey: ['segment-counts'] });
    },
  });
}

type TopicRef = { id: string; name: string; description: string | null };
type ContactTopic = TopicRef & { subscription: Subscription };

export function useSetContactTopic() {
  const qc = useQueryClient();
  return useMutation({
    meta: {
      event: 'contact_topic_changed',
      props: (v: { subscription: Subscription }) => ({ subscription: v.subscription }),
    },
    mutationFn: ({ id, topic, subscription }: { id: string; topic: TopicRef; subscription: Subscription }) =>
      updateContactTopics(id, [{ id: topic.id, subscription }]),
    onMutate: ({ id, topic, subscription }) => {
      const key = ['contact', id, 'topics'];
      const before = qc.getQueryData<ContactTopic[]>(key);
      qc.setQueryData<ContactTopic[]>(key, (l = []) => [
        ...l.filter((x) => x.id !== topic.id),
        { ...topic, subscription },
      ]);
      return { before };
    },
    onError: (_e, { id }, ctx) => qc.setQueryData(['contact', id, 'topics'], ctx?.before),
    onSettled: (_r, _e, { id }) => qc.invalidateQueries({ queryKey: ['contact', id, 'topics'] }),
  });
}

// ---- Suppressions

export type SuppressionFilter = 'all' | 'bounce' | 'complaint' | 'manual';

export function useSuppressions() {
  return useCursorList(['suppressions'], (after) => listSuppressions({ limit: 100, after }));
}

// "Is this address suppressed?" answered by the API for a full address, not by the loaded pages.
// null: not suppressed (404).
export function useSuppressionLookup(email: string | null) {
  return useQuery({
    queryKey: ['suppression', email],
    enabled: !!email,
    staleTime: 60_000,
    queryFn: ({ signal }) =>
      withReq({ signal }, () =>
        getSuppression(email!).catch((e) => {
          if (e instanceof ApiError && e.status === 404) return null;
          throw e;
        }),
      ),
  });
}

// A contact by full email address, for searching audiences bigger than the loaded pages.
export function useContactLookup(email: string | null) {
  return useQuery({
    queryKey: ['contact', email],
    enabled: !!email,
    staleTime: 60_000,
    queryFn: ({ signal }) =>
      withReq({ signal }, () =>
        getContact(email!).catch((e) => {
          if (e instanceof ApiError && e.status === 404) return null;
          throw e;
        }),
      ),
  });
}

export function useRemoveSuppression() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'suppression_removed' },
    mutationFn: (id: string) => removeSuppression(id),
    onSuccess: (_r, id) =>
      qc.setQueryData<InfiniteData<Page<Suppression>>>(['suppressions'], (d) =>
        d ? { ...d, pages: d.pages.map((p) => ({ ...p, data: p.data.filter((s) => s.id !== id) })) } : d,
      ),
    onSettled: () => qc.invalidateQueries({ queryKey: ['suppressions'] }),
  });
}

const BATCH = 100; // API limit per batch request

export type BatchResult = { ok: number; failed: string[]; error?: string };

// In chunks of 100, one after the other, so a long paste stays under the team's rate limit. A failed
// chunk does not stop the rest; what was left is returned for the screen to report.
async function inChunks(items: string[], run: (chunk: string[]) => Promise<unknown>): Promise<BatchResult> {
  const r: BatchResult = { ok: 0, failed: [] };
  for (let i = 0; i < items.length; i += BATCH) {
    const chunk = items.slice(i, i + BATCH);
    try {
      await run(chunk);
      r.ok += chunk.length;
    } catch (e) {
      r.failed.push(...chunk);
      r.error ??= e instanceof Error ? e.message : undefined;
    }
  }
  if (!r.ok) throw new Error(r.error ?? 'batch_failed');
  return r;
}

export function useAddSuppressions() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'suppressions_added', props: (v: string[]) => ({ count: v.length }) },
    mutationFn: (emails: string[]) => inChunks(emails, addSuppressions),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['suppressions'] });
      qc.invalidateQueries({ queryKey: ['suppression'] });
    },
  });
}

export function useRemoveSuppressions() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'suppressions_removed', props: (v: string[]) => ({ count: v.length }) },
    mutationFn: (ids: string[]) => inChunks(ids, removeSuppressions),
    onSuccess: (r, ids) => {
      const gone = new Set(ids.filter((id) => !r.failed.includes(id)));
      qc.setQueryData<InfiniteData<Page<Suppression>>>(['suppressions'], (d) =>
        d ? { ...d, pages: d.pages.map((p) => ({ ...p, data: p.data.filter((s) => !gone.has(s.id)) })) } : d,
      );
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['suppressions'] });
      qc.invalidateQueries({ queryKey: ['suppression'] });
    },
  });
}
