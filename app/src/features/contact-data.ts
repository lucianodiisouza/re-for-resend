import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { Alert } from 'react-native';

import { withReq } from '@/api/client';
import {
  createContactImport,
  createContactProperty,
  deleteContactProperty,
  getContactImport,
  listContactImports,
  updateContactProperty,
  type ContactImport,
  type ContactImportStatus,
  type ContactProperty,
} from '@/api/resend';
import { useAction } from '@/features/actions';
import { guard } from '@/lib/biometric';
import { formatNumber } from '@/lib/format';
import type { Palette } from '@/theme/tokens';

// Contact property definitions (CRUD) and CSV imports, both reached from Contatos.

// ---- Properties

// Same rule as the API: letters, digits and underscores, up to 50 characters.
export const PROPERTY_KEY = /^[A-Za-z0-9_]{1,50}$/;

export const useCreateContactProperty = () =>
  useAction(
    { event: 'contact_property_created', props: (v: { type: string }) => ({ type: v.type }) },
    (v: { key: string; type: ContactProperty['type']; fallback_value?: string | number }) => createContactProperty(v),
    () => [['contact-properties']],
  );

export const useUpdateContactProperty = () =>
  useAction(
    { event: 'contact_property_updated' },
    ({ id, fallback }: { id: string; fallback: string | number | null }) => updateContactProperty(id, fallback),
    () => [['contact-properties']],
  );

// A contact detail may show a value for the deleted key: those are refreshed too.
export const useDeleteContactProperty = () =>
  useAction(
    { event: 'contact_property_deleted' },
    (id: string) => deleteContactProperty(id),
    () => [['contact-properties'], ['contact']],
  );

// ---- Imports

const active = (s: ContactImportStatus) => s === 'queued' || s === 'in_progress';
// An import runs in the background on Resend: the screens check again while one is running.
const POLL_MS = 10_000;

export function importColors(t: Palette, s: ContactImportStatus) {
  if (s === 'completed') return { fg: t.ok, bg: t.okBg };
  if (s === 'failed') return { fg: t.warn, bg: t.warnBg };
  if (s === 'in_progress') return { fg: t.info, bg: t.infoBg };
  return { fg: t.neutral, bg: t.fill };
}

// Rows handled so far out of the file's total; null while the total is not known yet.
export function importProgress(i: ContactImport) {
  const c = i.counts;
  if (!c || !c.total) return null;
  const done = c.created + c.updated + c.skipped + c.failed;
  return { done, total: c.total, ratio: Math.min(1, done / c.total) };
}

// "1.200 linhas · 800 novos · 300 atualizados · 25 com erro", leaving out what is zero.
export function countsLine(tr: (k: string, o?: Record<string, unknown>) => string, i: ContactImport) {
  const c = i.counts;
  if (!c) return null;
  const part = (k: string, n: number) => (n ? tr(`contactData.counts.${k}`, { count: n, n: formatNumber(n) }) : null);
  return [
    part('total', c.total),
    part('created', c.created),
    part('updated', c.updated),
    part('skipped', c.skipped),
    part('failed', c.failed),
  ]
    .filter(Boolean)
    .join(' · ');
}

export function useContactImports() {
  const q = useInfiniteQuery({
    queryKey: ['contact-imports'],
    staleTime: 30_000,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => withReq({ signal }, () => listContactImports({ limit: 50, after: pageParam })),
    getNextPageParam: (last) => (last.has_more ? last.data.at(-1)?.id : undefined),
    // Only the first page holds running imports (newest first), so only it is worth polling for.
    refetchInterval: (q) => (q.state.data?.pages[0]?.data.some((i) => active(i.status)) ? POLL_MS : false),
  });
  const items = (q.data?.pages ?? []).flatMap((p) => p.data);
  const loadMore = () => {
    if (q.hasNextPage && !q.isFetchingNextPage) q.fetchNextPage();
  };
  return { ...q, items, loadMore };
}

export function useContactImport(id: string | undefined) {
  return useQuery({
    queryKey: ['contact-import', id],
    enabled: !!id,
    staleTime: 15_000,
    queryFn: ({ signal }) => withReq({ signal }, () => getContactImport(id!)),
    refetchInterval: (q) => (q.state.data && active(q.state.data.status) ? POLL_MS : false),
  });
}

export const useCreateContactImport = () =>
  useAction(
    { event: 'contact_import_created', props: (v: { segments?: unknown[] }) => ({ segment: !!v.segments?.length }) },
    createContactImport,
    () => [['contact-imports'], ['contacts'], ['segment-counts']],
  );

// Resend accepts CSV files up to 200 MB.
export const MAX_IMPORT_BYTES = 200 * 1024 * 1024;

export type Delimiter = ',' | ';' | '\t';
export type PickedCsv = { uri: string; name: string; size: number; columns: string[]; delimiter: Delimiter };

// Resend reads only comma-separated files. Others (spreadsheets saved in pt-BR use ";") are rewritten
// with commas on the device before upload, which holds the whole file in memory: up to this size.
export const MAX_CONVERT_BYTES = 50 * 1024 * 1024;

const CSV_TYPES = [
  'text/csv',
  'text/comma-separated-values',
  'application/csv',
  'text/plain',
  'public.comma-separated-values-text',
];

// The system file picker, then the header row read from the first bytes of the file (the file itself
// is not loaded into memory: it is uploaded from where it sits).
export async function pickCsv(): Promise<PickedCsv | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: CSV_TYPES, copyToCacheDirectory: true });
  if (r.canceled || !r.assets[0]) return null;
  const a = r.assets[0];
  const file = new File(a.uri);
  const size = a.size ?? file.size ?? 0;
  return { uri: a.uri, name: a.name, size, ...readHeader(file) };
}

function readHeader(file: File): { columns: string[]; delimiter: Delimiter } {
  const h = file.open(FileMode.ReadOnly);
  try {
    const bytes = h.readBytesSync(64 * 1024);
    let end = bytes.indexOf(0x0a);
    if (end < 0) end = bytes.length;
    const line = utf8(bytes.subarray(0, end));
    const delimiter = detectDelimiter(line);
    return { columns: parseCsvLine(line, delimiter), delimiter };
  } finally {
    h.close();
  }
}

// UTF-8 bytes to a string without TextDecoder (not in every Hermes build).
function utf8(bytes: Uint8Array) {
  let s = '';
  for (const b of bytes) s += '%' + b.toString(16).padStart(2, '0');
  try {
    return decodeURIComponent(s);
  } catch {
    return String.fromCharCode(...bytes);
  }
}

// The separator of a header row: whichever of comma, semicolon and tab appears most outside quotes.
export function detectDelimiter(line: string): Delimiter {
  const n: Record<Delimiter, number> = { ',': 0, ';': 0, '\t': 0 };
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch in n) n[ch as Delimiter]++;
  }
  return (Object.keys(n) as Delimiter[]).reduce((a, b) => (n[b] > n[a] ? b : a), ',');
}

// One CSV line into fields: the delimiter outside quotes splits, "" inside quotes is a quote. A BOM and
// the line's trailing \r are dropped; empty names are left out.
export function parseCsvLine(line: string, delimiter: Delimiter = ','): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  const s = line.replace(/^﻿/, '').replace(/\r$/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out.filter(Boolean);
}

// The column most likely meant for a field: same name ignoring case, spaces, dashes and underscores.
export function guessColumn(columns: string[], names: string[]) {
  const norm = (x: string) => x.toLowerCase().replace(/[\s_-]/g, '');
  const wanted = names.map(norm);
  return columns.find((c) => wanted.includes(norm(c)));
}

// Destructive confirmation for deleting a property (Face ID when the user turned it on in Ajustes).
export function confirmDeleteProperty(
  tr: (k: string, o?: Record<string, unknown>) => string,
  key: string,
  run: () => void,
) {
  Alert.alert(tr('contactData.deleteTitle', { key }), tr('contactData.deleteBody'), [
    { text: tr('form.cancel'), style: 'cancel' },
    {
      text: tr('contactData.delete'),
      style: 'destructive',
      onPress: async () => {
        if (await guard(tr('lock.confirm'))) run();
      },
    },
  ]);
}

// A whole CSV with another separator, rewritten with commas: fields are read with quotes and line breaks
// inside quotes kept, then written back quoted where they hold a comma, a quote or a line break.
export function toCommaCsv(text: string, delimiter: Delimiter): string {
  const out: string[] = [];
  let row: string[] = [];
  let cur = '';
  let quoted = false;
  const put = (v: string) => row.push(/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      put(cur);
      cur = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      put(cur);
      out.push(row.join(','));
      row = [];
      cur = '';
    } else cur += ch;
  }
  if (cur || row.length) {
    put(cur);
    out.push(row.join(','));
  }
  return out.join('\n') + '\n';
}

// The file to upload: as picked when it already uses commas, otherwise a converted copy in the cache.
export async function uploadableCsv(csv: PickedCsv): Promise<{ uri: string; name: string }> {
  if (csv.delimiter === ',') return { uri: csv.uri, name: csv.name };
  const text = await new File(csv.uri).text();
  // In a folder of its own, under the picked file's name: the upload's filename is the file's.
  const dir = new Directory(Paths.cache, 'import');
  dir.create({ idempotent: true, intermediates: true });
  const name = csv.name.replace(/\.(csv|txt|tsv)$/i, '') + '.csv';
  const out = new File(dir, name);
  out.create({ overwrite: true });
  await out.write(toCommaCsv(text, csv.delimiter));
  return { uri: out.uri, name };
}
