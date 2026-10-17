import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';

import {
  addSuppression,
  createContact,
  createSegment,
  createTopic,
  deleteBroadcast,
  deleteContact,
  deleteDomain,
  deleteTemplate,
  deleteWebhook,
  duplicateBroadcast,
  duplicateTemplate,
  listBroadcastRecipients,
  listEmailAttachments,
  publishTemplate,
  renameApiKey,
  rescheduleEmail,
  rotateWebhookSecret,
  setWebhookEvents,
  updateDomain,
  type RecipientEvent,
} from '@/api/resend';

// Edits, deletes and creations on screens that already list things. Each mutation refreshes the
// lists it touches; screens decide about confirmation and Face ID.

export function useAction<V, R>(fn: (v: V) => Promise<R>, keys: (v: V, r?: R) => QueryKey[]) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: (r, _e, v) => {
      for (const k of keys(v, r)) qc.invalidateQueries({ queryKey: k });
    },
  });
}

export const useRenameApiKey = () =>
  useAction(
    ({ id, name }: { id: string; name: string }) => renameApiKey(id, name),
    () => [['api-keys']],
  );

export const useSetWebhookEvents = () =>
  useAction(
    ({ id, events }: { id: string; events: string[] }) => setWebhookEvents(id, events),
    () => [['webhooks']],
  );

export const useRotateSecret = () => useMutation({ mutationFn: (id: string) => rotateWebhookSecret(id) });

export const useDeleteWebhook = () =>
  useAction(
    (id: string) => deleteWebhook(id),
    () => [['webhooks'], ['alerts']],
  );

export const useUpdateDomain = () =>
  useAction(
    ({ id, ...body }: { id: string; open_tracking?: boolean; click_tracking?: boolean }) => updateDomain(id, body),
    (v) => [['domain', v.id], ['domains']],
  );

export const useDeleteDomain = () =>
  useAction(
    (id: string) => deleteDomain(id),
    () => [['domains']],
  );

export const useCreateContact = () => useAction(createContact, () => [['contacts'], ['segment-counts']]);
export const useDeleteContact = () =>
  useAction(
    (id: string) => deleteContact(id),
    () => [['contacts'], ['segment-counts']],
  );
export const useCreateSegment = () =>
  useAction(
    (name: string) => createSegment(name),
    () => [['segments']],
  );
export const useCreateTopic = () => useAction(createTopic, () => [['topics']]);
export const useAddSuppression = () =>
  useAction(
    (email: string) => addSuppression(email),
    () => [['suppressions']],
  );

export const useDuplicateBroadcast = () =>
  useAction(
    (id: string) => duplicateBroadcast(id),
    () => [['broadcasts']],
  );
export const useDeleteBroadcast = () =>
  useAction(
    (id: string) => deleteBroadcast(id),
    () => [['broadcasts']],
  );

export const usePublishTemplate = () =>
  useAction(
    (id: string) => publishTemplate(id),
    (id) => [['template', id], ['templates']],
  );
export const useDuplicateTemplate = () =>
  useAction(
    (id: string) => duplicateTemplate(id),
    () => [['templates']],
  );
export const useDeleteTemplate = () =>
  useAction(
    (id: string) => deleteTemplate(id),
    () => [['templates']],
  );

export const useReschedule = () =>
  useAction(
    ({ id, at }: { id: string; at: string }) => rescheduleEmail(id, at),
    (v) => [['email', v.id], ['emails']],
  );

export function useRecipients(id: string | undefined, type: RecipientEvent) {
  return useInfiniteQuery({
    queryKey: ['recipients', id, type],
    enabled: !!id,
    staleTime: 60_000,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => listBroadcastRecipients(id!, { type, limit: 50, after: pageParam }),
    getNextPageParam: (last) => (last.has_more ? last.data.at(-1)?.id : undefined),
  });
}

// Download links are signed and expire, so they are fetched when the email opens, not cached for long.
export function useAttachments(id: string | undefined) {
  return useQuery({
    queryKey: ['attachments', id],
    enabled: !!id,
    staleTime: 5 * 60_000,
    queryFn: () => listEmailAttachments(id!).then((r) => r.data),
  });
}
