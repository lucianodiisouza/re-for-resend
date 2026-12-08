import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { useRef } from 'react';

import { withReq } from '@/api/client';
import {
  cancelEmail,
  getEmail,
  listEmails,
  sendEmail,
  shareEmail,
  type Email,
  type EmailEvent,
  type EmailSummary,
} from '@/api/resend';
import type { Palette } from '@/theme/tokens';

const PAGE = 50;

// Resend returns "2026-04-03 22:13:42.674981+00", which Hermes' Date does not parse.
export function parseApiDate(s: string) {
  const iso = s
    .replace(' ', 'T')
    .replace(/(\.\d{3})\d+/, '$1')
    .replace(/([+-]\d{2})$/, '$1:00');
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? Date.parse(s) : ms;
}

export type StatusKind = 'ok' | 'info' | 'warn' | 'neutral';

const kindOf: Record<EmailEvent, StatusKind> = {
  delivered: 'ok',
  opened: 'info',
  clicked: 'info',
  bounced: 'warn',
  complained: 'warn',
  failed: 'warn',
  suppressed: 'warn',
  delivery_delayed: 'warn',
  queued: 'neutral',
  scheduled: 'neutral',
  sent: 'neutral',
  canceled: 'neutral',
};

export function statusKind(e: EmailEvent): StatusKind {
  return kindOf[e] ?? 'neutral';
}

export function statusColors(t: Palette, e: EmailEvent) {
  switch (statusKind(e)) {
    case 'ok':
      return { fg: t.ok, bg: t.okBg };
    case 'info':
      return { fg: t.info, bg: t.infoBg };
    case 'warn':
      return { fg: t.warn, bg: t.warnBg };
    default:
      return { fg: t.neutral, bg: t.fill };
  }
}

export type EmailFilter = 'all' | 'delivered' | 'problems' | 'scheduled';

export function matchesFilter(e: EmailSummary, f: EmailFilter) {
  if (f === 'all') return true;
  if (f === 'scheduled') return e.last_event === 'scheduled';
  if (f === 'problems') return statusKind(e.last_event) === 'warn';
  return e.last_event === 'delivered' || e.last_event === 'opened' || e.last_event === 'clicked';
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const looksLikeId = (s: string) => UUID.test(s.trim());

export function matchesSearch(e: EmailSummary, q: string) {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return (
    e.subject?.toLowerCase().includes(s) ||
    e.to.some((a) => a.toLowerCase().includes(s)) ||
    e.id.toLowerCase().startsWith(s)
  );
}

// The list endpoint has no server-side search or filter, so both run over the pages loaded so far.
export function useEmails() {
  return useInfiniteQuery({
    queryKey: ['emails'],
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => withReq({ signal }, () => listEmails({ limit: PAGE, after: pageParam })),
    getNextPageParam: (last) => (last.has_more ? last.data.at(-1)?.id : undefined),
  });
}

export function useEmail(id: string | undefined) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: ['email', id],
    enabled: !!id,
    staleTime: 60_000,
    // Typed parameter: keeps TypeScript inferring the data type from queryFn, not from placeholderData.
    queryFn: ({ signal }: { signal: AbortSignal }) => withReq({ signal }, () => getEmail(id!)),
    // The list row already has most fields: show them while the full email loads.
    placeholderData: () => {
      const pages = qc.getQueryData<{ pages: { data: EmailSummary[] }[] }>(['emails'])?.pages ?? [];
      for (const p of pages) {
        const hit = p.data.find((e) => e.id === id);
        if (hit) return { ...hit, html: null, text: null } as Email;
      }
      return undefined;
    },
  });
}

export function useShareEmail() {
  return useMutation({ meta: { event: 'email_shared' }, mutationFn: (id: string) => shareEmail(id) });
}

export function useCancelEmail() {
  const qc = useQueryClient();
  return useMutation({
    meta: { event: 'email_canceled' },
    mutationFn: (id: string) => cancelEmail(id),
    onSuccess: (_r, id) => {
      qc.invalidateQueries({ queryKey: ['email', id] });
      qc.invalidateQueries({ queryKey: ['emails'] });
    },
  });
}

// Resend sends a copy of the original: same sender, recipients, content and tags. Attachments are not
// returned by Retrieve Email, so they are not part of the copy.
// A retry after a failed attempt reuses the idempotency key, so a send that reached Resend before the
// connection dropped is not sent twice; after a success the next resend is a new email.
export function useResendEmail() {
  const qc = useQueryClient();
  const key = useRef<{ id: string; key: string } | null>(null);
  return useMutation({
    meta: { event: 'email_resent' },
    mutationFn: (e: Email) => {
      if (key.current?.id !== e.id) key.current = { id: e.id, key: Crypto.randomUUID() };
      return sendEmail({
        from: e.from,
        to: e.to,
        subject: e.subject,
        html: e.html ?? undefined,
        text: e.text ?? undefined,
        cc: e.cc?.length ? e.cc : undefined,
        bcc: e.bcc?.length ? e.bcc : undefined,
        reply_to: e.reply_to?.length ? e.reply_to : undefined,
        tags: e.tags?.length ? e.tags : undefined,
      }, key.current.key);
    },
    onSuccess: () => {
      key.current = null;
      qc.invalidateQueries({ queryKey: ['emails'] });
    },
  });
}
