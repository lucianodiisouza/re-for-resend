import { withReq } from '@/api/client';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { TFunction } from 'i18next';

import {
  deleteAutomation,
  duplicateAutomation,
  getAutomation,
  createAutomation,
  getAutomationRun,
  listAutomationRuns,
  listEvents,
  cancelAutomationRun,
  createEvent,
  deleteEvent,
  sendEvent,
  updateEvent,
  type EventFieldType,
  listAutomations,
  stopAutomation,
  updateAutomation,
  type Automation,
  type AutomationGraph,
  type AutomationStep,
  type ConnectionType,
  type RunStatus,
} from '@/api/resend';
import { useAction } from '@/features/actions';
import { useCursorList } from '@/features/audience';
import type { Palette } from '@/theme/tokens';

export type AutomationFilter = 'all' | 'enabled' | 'disabled';
export type RunFilter = 'all' | 'running' | 'completed' | 'failed' | 'cancelled';

// The status filter runs on the server, so "disabled" finds every disabled automation, not only the
// ones in the loaded pages.
export function useAutomations(filter: AutomationFilter = 'all') {
  const status = filter === 'all' ? undefined : filter;
  return useCursorList(['automations', filter], (after) => listAutomations({ limit: 100, after, status }));
}

export function useAutomation(id: string | undefined) {
  return useQuery({
    queryKey: ['automation', id],
    enabled: !!id,
    staleTime: 60_000,
    queryFn: ({ signal }) => withReq({ signal }, () => getAutomation(id!)),
  });
}

export function useRuns(id: string | undefined, filter: RunFilter) {
  return useInfiniteQuery({
    queryKey: ['automation-runs', id, filter],
    enabled: !!id,
    staleTime: 30_000,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      listAutomationRuns(id!, { limit: 30, after: pageParam, status: filter === 'all' ? undefined : filter }),
    getNextPageParam: (last) => (last.has_more ? last.data.at(-1)?.id : undefined),
  });
}

export function useRun(id: string | undefined, runId: string | undefined) {
  return useQuery({
    queryKey: ['automation-run', id, runId],
    enabled: !!id && !!runId,
    staleTime: 15_000,
    queryFn: ({ signal }) => withReq({ signal }, () => getAutomationRun(id!, runId!)),
  });
}

const touched = (id: string) => [['automation', id], ['automations']];

// Event names for the trigger and wait pickers, with their payload fields for rule suggestions.
export function useEvents() {
  return useCursorList(['events'], (after) => listEvents({ limit: 100, after }));
}

export type EventSchema = Record<string, EventFieldType>;

export const useSaveEvent = () =>
  useAction(
    { event: 'event_saved', props: (v: { created: boolean }) => ({ created: v.created }) },
    ({ name, schema, created }: { name: string; schema: EventSchema | null; created: boolean }) =>
      created ? createEvent({ name, schema: schema ?? undefined }) : updateEvent(name, schema),
    () => [['events']],
  );

export const useDeleteEvent = () =>
  useAction(
    { event: 'event_deleted' },
    (name: string) => deleteEvent(name),
    () => [['events']],
  );

export const useSendEvent = () =>
  useAction(
    { event: 'event_sent' },
    ({ key, ...body }: { event: string; email: string; payload?: Record<string, unknown>; key: string }) =>
      sendEvent(body, key),
    () => [['automation-runs']],
  );

export const useCancelRun = () =>
  useAction(
    { event: 'automation_run_cancelled' },
    ({ id, run }: { id: string; run: string }) => cancelAutomationRun(id, run),
    (v) => [
      ['automation-run', v.id, v.run],
      ['automation-runs', v.id],
    ],
  );

type Save = { id?: string; name?: string; graph: AutomationGraph };

// Creates a disabled automation, or replaces the graph (and name) of an existing one.
export const useSaveAutomation = () =>
  useAction(
    { event: 'automation_saved', props: (v: Save) => ({ created: !v.id, steps: v.graph.steps.length }) },
    ({ id, name, graph }: Save) =>
      id
        ? updateAutomation(id, { name, ...graph })
        : createAutomation({ name: name ?? '', status: 'disabled', ...graph }),
    (v) => (v.id ? touched(v.id) : [['automations']]),
  );

export const useRenameAutomation = () =>
  useAction(
    { event: 'automation_renamed' },
    ({ id, name }: { id: string; name: string }) => updateAutomation(id, { name }),
    (v) => touched(v.id),
  );

// Turning on goes through Update; turning off uses Stop, the endpoint Resend documents for halting it.
export const useToggleAutomation = () =>
  useAction(
    { event: 'automation_toggled', props: (v: { on: boolean }) => ({ on: v.on }) },
    ({ id, on }: { id: string; on: boolean }) =>
      on ? updateAutomation(id, { status: 'enabled' }) : stopAutomation(id),
    (v) => [...touched(v.id), ['automation-runs', v.id]],
  );

export const useDuplicateAutomation = () =>
  useAction(
    { event: 'automation_duplicated' },
    (id: string) => duplicateAutomation(id),
    () => [['automations']],
  );

export const useDeleteAutomation = () =>
  useAction(
    { event: 'automation_deleted' },
    (id: string) => deleteAutomation(id),
    () => [['automations']],
  );

export function runColors(t: Palette, s: RunStatus) {
  if (s === 'completed') return { fg: t.ok, bg: t.okBg };
  if (s === 'failed' || s === 'quota_exceeded') return { fg: t.warn, bg: t.warnBg };
  if (s === 'running' || s === 'waiting') return { fg: t.info, bg: t.infoBg };
  return { fg: t.neutral, bg: t.fill };
}

// ---- Workflow as a list: steps in the order a contact meets them, starting at the trigger.

export type FlowStep = { step: AutomationStep; via?: ConnectionType; depth: number };

export function flatten(a: Automation): FlowStep[] {
  const byKey = new Map(a.steps.map((s) => [s.key, s]));
  const out = new Map<string, FlowStep>();
  const start = a.steps.find((s) => s.type === 'trigger') ?? a.steps[0];
  const queue: FlowStep[] = start ? [{ step: start, depth: 0 }] : [];
  while (queue.length) {
    const cur = queue.shift()!;
    if (out.has(cur.step.key)) continue;
    out.set(cur.step.key, cur);
    const next = a.connections.filter((c) => c.from === cur.step.key);
    const branches = next.length > 1;
    for (const c of next) {
      const s = byKey.get(c.to);
      if (s && !out.has(s.key)) queue.push({ step: s, via: c.type, depth: cur.depth + (branches ? 1 : 0) });
    }
  }
  // Steps no connection reaches still show, at the end.
  for (const s of a.steps) if (!out.has(s.key)) out.set(s.key, { step: s, depth: 0 });
  return [...out.values()];
}

type Rule = { type?: string; field?: string; operator?: string; value?: unknown; rules?: Rule[] };

const show = (v: unknown): string => {
  if (v && typeof v === 'object' && 'var' in v) return `{${String((v as { var: unknown }).var)}}`;
  return typeof v === 'string' ? `"${v}"` : JSON.stringify(v);
};

export function describeRule(tr: TFunction, r: Rule | undefined): string {
  if (!r) return '';
  if (r.type === 'and' || r.type === 'or') {
    return (r.rules ?? []).map((x) => describeRule(tr, x)).join(` ${tr(`automations.rule.${r.type}`)} `);
  }
  const op = tr(`automations.op.${r.operator}`, { defaultValue: r.operator ?? '' });
  return r.operator === 'exists' || r.operator === 'is_empty'
    ? `${r.field} ${op}`
    : `${r.field} ${op} ${show(r.value)}`;
}

// One line under the step title with what it does; template and segment names come from the caller.
export function describeStep(
  tr: TFunction,
  s: AutomationStep,
  names: { template?: (id: string) => string | undefined; segment?: (id: string) => string | undefined } = {},
): string {
  const c = s.config as Record<string, any>;
  switch (s.type) {
    case 'trigger':
      return String(c.event_name ?? '');
    case 'delay':
      return String(c.duration ?? '');
    case 'wait_for_event':
      return [c.event_name, c.timeout && tr('automations.timeout', { value: c.timeout })].filter(Boolean).join(' · ');
    case 'condition':
      return describeRule(tr, c as Rule);
    case 'send_email': {
      const id = c.template?.id as string | undefined;
      return [id && (names.template?.(id) ?? id), c.subject].filter(Boolean).join(' · ');
    }
    case 'add_to_segment':
      return c.segment_id ? (names.segment?.(c.segment_id) ?? c.segment_id) : '';
    case 'contact_update':
      return [
        ...['first_name', 'last_name', 'unsubscribed'].filter((k) => k in c),
        ...Object.keys(c.properties ?? {}),
      ].join(', ');
    default:
      return '';
  }
}

// "1,2 s", "5 min", "2 h 3 min", "4 d": same units in both languages.
export function formatDuration(ms: number) {
  const s = ms / 1000;
  if (s < 60) return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: s < 10 ? 1 : 0 }).format(s)} s`;
  const min = Math.round(s / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
  return `${Math.round(h / 24)} d`;
}
