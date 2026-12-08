import { withReq } from '@/api/client';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type MutationMeta,
  type QueryKey,
} from '@tanstack/react-query';

import {
  addSuppression,
  createContact,
  createSegment,
  createTopic,
  deleteBroadcast,
  deleteContact,
  deleteDomain,
  deleteSegment,
  deleteTemplate,
  deleteTopic,
  deleteWebhook,
  duplicateBroadcast,
  duplicateTemplate,
  listBroadcastClickedLinks,
  listBroadcastRecipients,
  listEmailAttachments,
  publishTemplate,
  renameApiKey,
  renameSegment,
  rescheduleEmail,
  rotateWebhookSecret,
  setWebhookEvents,
  updateDomain,
  updateTopic,
  type RecipientEvent,
  createTemplate,
  updateTemplate,
  type TemplateInput,
} from '@/api/resend';

// Edits, deletes and creations on screens that already list things. Each mutation refreshes the
// lists it touches; screens decide about confirmation and Face ID. `meta.event` names the analytics
// event logged on success (the MutationCache in _layout tracks it, and failures as action_failed).

export function useAction<V, R>(meta: MutationMeta, fn: (v: V) => Promise<R>, keys: (v: V, r?: R) => QueryKey[]) {
  const qc = useQueryClient();
  return useMutation({
    meta,
    mutationFn: fn,
    onSettled: (r, _e, v) => {
      for (const k of keys(v, r)) qc.invalidateQueries({ queryKey: k });
    },
  });
}

export const useRenameApiKey = () =>
  useAction(
    { event: 'api_key_renamed' },
    ({ id, name }: { id: string; name: string }) => renameApiKey(id, name),
    () => [['api-keys']],
  );

export const useSetWebhookEvents = () =>
  useAction(
    {
      event: 'webhook_events_changed',
      props: (v: { events: string[]; endpoint?: string }) => ({ events: v.events.length, endpoint: !!v.endpoint }),
    },
    ({ id, ...body }: { id: string; events: string[]; endpoint?: string }) => setWebhookEvents(id, body),
    () => [['webhooks']],
  );

export const useRotateSecret = () =>
  useMutation({ meta: { event: 'webhook_secret_rotated' }, mutationFn: (id: string) => rotateWebhookSecret(id) });

export const useDeleteWebhook = () =>
  useAction(
    { event: 'webhook_deleted' },
    (id: string) => deleteWebhook(id),
    () => [['webhooks'], ['alerts']],
  );

export const useUpdateDomain = () =>
  useAction(
    {
      event: 'domain_tracking_changed',
      props: (v: { open_tracking?: boolean; click_tracking?: boolean }) => ({
        open_tracking: v.open_tracking,
        click_tracking: v.click_tracking,
      }),
    },
    ({ id, ...body }: { id: string; open_tracking?: boolean; click_tracking?: boolean }) => updateDomain(id, body),
    (v) => [['domain', v.id], ['domains']],
  );

export const useDeleteDomain = () =>
  useAction(
    { event: 'domain_deleted' },
    (id: string) => deleteDomain(id),
    () => [['domains']],
  );

export const useCreateContact = () =>
  useAction(
    { event: 'contact_created', props: (v: { segments?: unknown[] }) => ({ with_segment: !!v.segments?.length }) },
    createContact,
    () => [['contacts'], ['segment-counts']],
  );
export const useDeleteContact = () =>
  useAction(
    { event: 'contact_deleted' },
    (id: string) => deleteContact(id),
    () => [['contacts'], ['segment-counts']],
  );
export const useCreateSegment = () =>
  useAction(
    { event: 'segment_created' },
    (name: string) => createSegment(name),
    () => [['segments']],
  );
export const useCreateTopic = () => useAction({ event: 'topic_created' }, createTopic, () => [['topics']]);
export const useRenameSegment = () =>
  useAction(
    { event: 'segment_renamed' },
    ({ id, name }: { id: string; name: string }) => renameSegment(id, name),
    () => [['segments']],
  );
export const useDeleteSegment = () =>
  useAction(
    { event: 'segment_deleted' },
    (id: string) => deleteSegment(id),
    () => [['segments'], ['segment-counts']],
  );
export const useRenameTopic = () =>
  useAction(
    { event: 'topic_renamed' },
    ({ id, name }: { id: string; name: string }) => updateTopic(id, { name }),
    () => [['topics']],
  );
export const useDeleteTopic = () =>
  useAction(
    { event: 'topic_deleted' },
    (id: string) => deleteTopic(id),
    () => [['topics']],
  );
export const useAddSuppression = () =>
  useAction(
    { event: 'suppression_added' },
    (email: string) => addSuppression(email),
    () => [['suppressions']],
  );

export const useDuplicateBroadcast = () =>
  useAction(
    { event: 'broadcast_duplicated' },
    (id: string) => duplicateBroadcast(id),
    () => [['broadcasts']],
  );
export const useDeleteBroadcast = () =>
  useAction(
    { event: 'broadcast_deleted' },
    (id: string) => deleteBroadcast(id),
    () => [['broadcasts']],
  );

export const usePublishTemplate = () =>
  useAction(
    { event: 'template_published' },
    (id: string) => publishTemplate(id),
    (id) => [['template', id], ['templates']],
  );
export const useDuplicateTemplate = () =>
  useAction(
    { event: 'template_duplicated' },
    (id: string) => duplicateTemplate(id),
    () => [['templates']],
  );
export const useDeleteTemplate = () =>
  useAction(
    { event: 'template_deleted' },
    (id: string) => deleteTemplate(id),
    () => [['templates']],
  );

export const useReschedule = () =>
  useAction(
    { event: 'email_rescheduled' },
    ({ id, at }: { id: string; at: string }) => rescheduleEmail(id, at),
    (v) => [['email', v.id], ['emails']],
  );

export function useRecipients(id: string | undefined, type: RecipientEvent) {
  return useInfiniteQuery({
    queryKey: ['recipients', id, type],
    enabled: !!id,
    staleTime: 60_000,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      withReq({ signal }, () => listBroadcastRecipients(id!, { type, limit: 50, after: pageParam })),
    getNextPageParam: (last) => (last.has_more ? last.data.at(-1)?.id : undefined),
  });
}

export function useClickedLinks(id: string | undefined) {
  return useInfiniteQuery({
    queryKey: ['clicked-links', id],
    enabled: !!id,
    staleTime: 5 * 60_000,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      withReq({ signal }, () => listBroadcastClickedLinks(id!, { limit: 50, after: pageParam })),
    getNextPageParam: (last) => (last.has_more ? last.data.at(-1)?.id : undefined),
  });
}

// Download links are signed and expire, so they are fetched when the email opens, not cached for long.
export function useAttachments(id: string | undefined) {
  return useQuery({
    queryKey: ['attachments', id],
    enabled: !!id,
    staleTime: 5 * 60_000,
    queryFn: ({ signal }) => withReq({ signal }, () => listEmailAttachments(id!).then((r) => r.data)),
  });
}

// ---- Templates: create and edit

export const useSaveTemplate = () =>
  useAction(
    { event: 'template_saved', props: (v: { id?: string }) => ({ created: !v.id }) },
    ({ id, body }: { id?: string; body: TemplateInput }) =>
      id ? updateTemplate(id, body) : createTemplate(body as TemplateInput & { name: string; html: string }),
    (v, r) => [['templates'], ['template', v.id ?? r?.id]],
  );
