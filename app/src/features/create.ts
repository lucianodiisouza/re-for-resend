import { useMutation, useQueryClient } from '@tanstack/react-query';

import {
  createApiKey,
  createBroadcast,
  createDomain,
  createWebhook,
  sendBroadcast,
  sendEmail,
  updateBroadcast,
  type BroadcastPatch,
  type Domain,
  type SendEmailBody,
} from '@/api/resend';
import { useDomains } from '@/features/overview';
import { isRelayHook } from '@/lib/config';

// Mutations behind the creation sheets. Each one refreshes the list it adds to.

export function useCreateApiKey() {
  const qc = useQueryClient();
  return useMutation({
    meta: {
      event: 'api_key_created',
      props: (v: { permission: string; domain_id?: string }) => ({
        permission: v.permission,
        domain_scoped: !!v.domain_id,
      }),
    },
    mutationFn: createApiKey,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['api-keys'] }),
  });
}

export function useCreateDomain() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'domain_created', props: (v: { region?: string }) => ({ region: v.region ?? null }) },
    mutationFn: createDomain,
    onSuccess: (d) => {
      qc.setQueryData(['domain', d.id], d);
      qc.invalidateQueries({ queryKey: ['domains'] });
    },
  });
}

export function useCreateWebhook() {
  const qc = useQueryClient();
  return useMutation({
    meta: {
      event: 'webhook_created',
      props: (v: { events: string[]; endpoint: string }) => ({
        events: v.events.length,
        relay: isRelayHook(v.endpoint),
      }),
    },
    mutationFn: createWebhook,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['webhooks'] }),
  });
}

export function useSendEmail() {
  const qc = useQueryClient();
  return useMutation({
    meta: {
      event: 'email_sent',
      props: ({ body: v }: { body: SendEmailBody }) => ({
        recipients: v.to.length + (v.cc?.length ?? 0) + (v.bcc?.length ?? 0),
        scheduled: !!v.scheduled_at,
        html: !!v.html,
        template: !!v.template,
        attachments: v.attachments?.length ?? 0,
        topic: !!v.topic_id,
        tags: v.tags?.length ?? 0,
      }),
    },
    mutationFn: ({ body, key }: { body: SendEmailBody; key?: string }) => sendEmail(body, key),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['emails'] }),
  });
}

export function useCreateBroadcast() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'broadcast_created' },
    mutationFn: createBroadcast,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['broadcasts'] }),
  });
}

export function useSendBroadcast() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'broadcast_sent', props: (v: { at?: string }) => ({ scheduled: !!v.at }) },
    mutationFn: ({ id, at }: { id: string; at?: string }) => sendBroadcast(id, at),
    onSettled: (_r, _e, { id }) => {
      qc.invalidateQueries({ queryKey: ['broadcast', id] });
      qc.invalidateQueries({ queryKey: ['broadcasts'] });
    },
  });
}

export function useUpdateBroadcast() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'broadcast_updated' },
    mutationFn: ({ id, body }: { id: string; body: BroadcastPatch }) => updateBroadcast(id, body),
    onSettled: (_r, _e, { id }) => {
      qc.invalidateQueries({ queryKey: ['broadcast', id] });
      qc.invalidateQueries({ queryKey: ['broadcasts'] });
    },
  });
}

// Domains that can send: verified ones (a sender address must use one of them).
export function useSenderDomains() {
  const q = useDomains();
  const list: Domain[] = (q.data ?? []).filter((d) => d.status === 'verified');
  return { ...q, list };
}

// Scheduling presets instead of a date picker: they cover what people pick on a phone.
export type When = 'now' | 'hour' | 'tomorrow' | 'monday';

export function scheduleAt(w: When, now = new Date()): string | undefined {
  if (w === 'now') return undefined;
  const d = new Date(now);
  if (w === 'hour') return new Date(now.getTime() + 3_600_000).toISOString();
  if (w === 'tomorrow') d.setDate(d.getDate() + 1);
  if (w === 'monday') d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
  d.setHours(9, 0, 0, 0);
  return d.toISOString();
}

// Plain text typed on the phone, as minimal HTML: paragraphs and line breaks, everything escaped.
export function textToHtml(text: string) {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return text
    .trim()
    .split(/\n{2,}/)
    .map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('\n');
}
