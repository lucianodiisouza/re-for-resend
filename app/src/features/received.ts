import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';

import { withReq } from '@/api/client';
import {
  getReceived,
  listReceived,
  listReceivedAttachments,
  type AuthResult,
  type ReceivedEmail,
  type ReceivedSummary,
} from '@/api/resend';
import type { Palette } from '@/theme/tokens';

const PAGE = 50;

export function useReceived() {
  return useInfiniteQuery({
    queryKey: ['received'],
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => withReq({ signal }, () => listReceived({ limit: PAGE, after: pageParam })),
    getNextPageParam: (last) => (last.has_more ? last.data.at(-1)?.id : undefined),
  });
}

export function useReceivedEmail(id: string | undefined) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: ['received-email', id],
    enabled: !!id,
    staleTime: 5 * 60_000,
    queryFn: ({ signal }: { signal: AbortSignal }) => withReq({ signal }, () => getReceived(id!)),
    // The list row has the envelope: show it while the body loads.
    placeholderData: (): ReceivedEmail | undefined => {
      const pages = qc.getQueryData<{ pages: { data: ReceivedSummary[] }[] }>(['received'])?.pages ?? [];
      for (const p of pages) {
        const hit = p.data.find((e) => e.id === id);
        if (hit) return { ...hit, html: null, text: null, headers: null, authentication: null, raw: null };
      }
      return undefined;
    },
  });
}

// Signed download URLs: kept only while the email is open and refetched once they could have expired.
export function useReceivedAttachments(id: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['received-attachments', id],
    enabled: !!id && enabled,
    staleTime: 10 * 60_000,
    gcTime: 10 * 60_000,
    queryFn: ({ signal }) => withReq({ signal }, () => listReceivedAttachments(id!).then((r) => r.data)),
  });
}

export function matchesReceived(e: ReceivedSummary, q: string) {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return (
    e.id.toLowerCase() === s ||
    e.from.toLowerCase().includes(s) ||
    (e.subject ?? '').toLowerCase().includes(s) ||
    e.to.some((a) => a.toLowerCase().includes(s))
  );
}

export function authColors(t: Palette, r: AuthResult) {
  if (r === 'pass') return { fg: t.ok, bg: t.okBg };
  if (r === 'fail') return { fg: t.warn, bg: t.warnBg };
  return { fg: t.neutral, bg: t.fill };
}

// "Ana <ana@x.com>" → { name: "Ana", address: "ana@x.com" }.
export function splitAddress(s: string) {
  const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(s);
  return m ? { name: m[1].trim(), address: m[2].trim() } : { name: '', address: s.trim() };
}
