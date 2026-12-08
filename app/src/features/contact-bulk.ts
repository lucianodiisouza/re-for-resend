import { useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { ApiError, withReq } from '@/api/client';
import { deleteContact, type Contact } from '@/api/resend';

type Page<T> = { has_more: boolean; data: T[] };

export type BulkResult = { deleted: string[]; failed: string[]; cancelled: boolean };

// Resend has no batch delete for contacts: one DELETE per contact, in order, through the client's
// queue at background priority, so the user's own taps go first and a 429 waits out retry-after in
// the client. A 404 means the contact is already gone, which is what was asked. Stopping aborts the
// request in flight; what wasn't confirmed stays for another try.
export function useBulkDeleteContacts() {
  const qc = useQueryClient();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const abort = useRef<AbortController | null>(null);

  const m = useMutation({
    meta: { event: 'contacts_bulk_deleted', props: (ids: string[]) => ({ count: ids.length }) },
    mutationFn: async (ids: string[]): Promise<BulkResult> => {
      const ctrl = new AbortController();
      abort.current = ctrl;
      const deleted: string[] = [];
      const failed: string[] = [];
      setProgress({ done: 0, total: ids.length });
      for (const id of ids) {
        if (ctrl.signal.aborted) break;
        try {
          await withReq({ signal: ctrl.signal, priority: 'background' }, () => deleteContact(id));
          deleted.push(id);
        } catch (e) {
          if (e instanceof ApiError && e.status === 404) deleted.push(id);
          else if (!ctrl.signal.aborted) failed.push(id);
        }
        setProgress({ done: deleted.length + failed.length, total: ids.length });
      }
      return { deleted, failed, cancelled: ctrl.signal.aborted };
    },
    onSettled: (r) => {
      abort.current = null;
      setProgress(null);
      if (r?.deleted.length) forgetContacts(qc, r.deleted);
    },
  });

  return { ...m, progress, cancel: () => abort.current?.abort() };
}

// Drops deleted contacts from every cached list and detail, then reloads only the first page of each
// list (refetching every loaded page would spend the team's rate limit on rows already on screen).
function forgetContacts(qc: ReturnType<typeof useQueryClient>, ids: string[]) {
  const gone = new Set(ids);
  qc.setQueriesData<InfiniteData<Page<Contact>>>({ queryKey: ['contacts'] }, (d) =>
    d
      ? {
          pages: d.pages.slice(0, 1).map((p) => ({ ...p, data: p.data.filter((c) => !gone.has(c.id)) })),
          pageParams: d.pageParams.slice(0, 1),
        }
      : d,
  );
  // Details are cached by id and, for address lookups, by email: both go.
  qc.removeQueries({
    predicate: (q) =>
      q.queryKey[0] === 'contact' &&
      (gone.has(String(q.queryKey[1])) || gone.has((q.state.data as Contact | undefined)?.id ?? '')),
  });
  qc.invalidateQueries({ queryKey: ['contacts'] });
  qc.invalidateQueries({ queryKey: ['segment-counts'] });
}
