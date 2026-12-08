import { withReq } from '@/api/client';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  deleteApiKey,
  getLog,
  listApiKeys,
  listLogs,
  getWebhookEvent,
  listWebhookAttempts,
  listWebhookEvents,
  listWebhooks,
  replayWebhookEvent,
  updateWebhook,
  type ApiKey,
  type LogEntry,
  type Webhook,
} from '@/api/resend';
import { parseApiDate } from '@/features/emails';

// API keys, webhooks and request logs: the "Operação" group of Mais.

export function useApiKeys() {
  return useQuery({ queryKey: ['api-keys'], staleTime: 60_000, queryFn: ({ signal }) => withReq({ signal }, () => listApiKeys().then((r) => r.data)) });
}

const STALE_DAYS = 90;

// A key never used, or unused for 90+ days, is likely forgotten and worth revoking.
export function idleDays(k: ApiKey, now = Date.now()) {
  const since = parseApiDate(k.last_used_at ?? k.created_at);
  const days = Math.floor((now - since) / 86_400_000);
  return days >= STALE_DAYS ? days : null;
}

export function useRevokeApiKey() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'api_key_revoked' },
    mutationFn: (id: string) => deleteApiKey(id),
    onSuccess: (_r, id) => qc.setQueryData<ApiKey[]>(['api-keys'], (d) => d?.filter((k) => k.id !== id)),
    onSettled: () => qc.invalidateQueries({ queryKey: ['api-keys'] }),
  });
}

export function useWebhooks() {
  return useQuery({ queryKey: ['webhooks'], staleTime: 60_000, queryFn: ({ signal }) => withReq({ signal }, () => listWebhooks().then((r) => r.data)) });
}

export function useToggleWebhook() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'webhook_toggled', props: (v: { status: string }) => ({ status: v.status }) },
    mutationFn: ({ id, status }: { id: string; status: Webhook['status'] }) => updateWebhook(id, { status }),
    onMutate: async ({ id, status }) => {
      await qc.cancelQueries({ queryKey: ['webhooks'] });
      const prev = qc.getQueryData<Webhook[]>(['webhooks']);
      qc.setQueryData<Webhook[]>(['webhooks'], (d) => d?.map((w) => (w.id === id ? { ...w, status } : w)));
      return { prev };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(['webhooks'], ctx?.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: ['webhooks'] }),
  });
}

export type LogFilter = 'all' | 'errors' | '429' | 'POST';

export function matchesLog(l: LogEntry, f: LogFilter) {
  if (f === 'errors') return l.response_status >= 400;
  if (f === '429') return l.response_status === 429;
  if (f === 'POST') return l.method === 'POST';
  return true;
}

export function useLogs() {
  return useInfiniteQuery({
    queryKey: ['logs'],
    staleTime: 30_000,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => withReq({ signal }, () => listLogs({ limit: 50, after: pageParam })),
    getNextPageParam: (last) => (last.has_more ? last.data.at(-1)?.id : undefined),
  });
}

// Fetched only when a row is expanded: the bodies are what explain an error.
export function useLog(id: string | undefined) {
  return useQuery({ queryKey: ['log', id], enabled: !!id, staleTime: Infinity, queryFn: ({ signal }) => withReq({ signal }, () => getLog(id!)) });
}

// ---- Webhook deliveries: what was sent to an endpoint, each attempt, and replays ----

export function useWebhookEvents(id: string | undefined) {
  return useInfiniteQuery({
    queryKey: ['webhook-events', id],
    enabled: !!id,
    staleTime: 30_000,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      withReq({ signal }, () => listWebhookEvents(id!, { limit: 50, after: pageParam })),
    getNextPageParam: (last) => (last.has_more ? last.data.at(-1)?.id : undefined),
  });
}

export function useWebhookEvent(id: string | undefined, eventId: string | undefined) {
  return useQuery({
    queryKey: ['webhook-event', id, eventId],
    enabled: !!id && !!eventId,
    staleTime: 15_000,
    queryFn: ({ signal }) => withReq({ signal }, () => getWebhookEvent(id!, eventId!)),
    // While Resend is still retrying, the status and next attempt move on their own.
    refetchInterval: (q) => (q.state.data && ['attempting', 'pending'].includes(q.state.data.status) ? 15_000 : false),
  });
}

export function useWebhookAttempts(id: string | undefined, eventId: string | undefined) {
  return useQuery({
    queryKey: ['webhook-attempts', id, eventId],
    enabled: !!id && !!eventId,
    staleTime: 15_000,
    queryFn: ({ signal }) =>
      withReq({ signal }, () => listWebhookAttempts(id!, eventId!, { limit: 100 }).then((r) => r.data)),
  });
}

export function useReplayWebhookEvent() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'webhook_event_replayed' },
    mutationFn: ({ id, eventId }: { id: string; eventId: string }) => replayWebhookEvent(id, eventId),
    onSuccess: (_r, { id, eventId }) => {
      qc.invalidateQueries({ queryKey: ['webhook-event', id, eventId] });
      qc.invalidateQueries({ queryKey: ['webhook-attempts', id, eventId] });
      qc.invalidateQueries({ queryKey: ['webhook-events', id] });
    },
  });
}
