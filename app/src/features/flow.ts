import type { Automation, AutomationConnection, AutomationStep, ConnectionType, StepType } from '@/api/resend';

// An automation graph as the editor sees it: a vertical list of steps where a condition (or a wait
// with a timeout) ends its list and opens one list per path. Resend stores steps + connections; the
// editor turns them into this tree and back.

export type Node = {
  key: string;
  type: StepType;
  config: Record<string, any>;
  branches?: Partial<Record<ConnectionType, Chain>>;
};

// `jump`: the list continues at a step placed elsewhere (a graph made in the dashboard where two
// paths join). Kept so saving does not drop the join.
export type Chain = { steps: Node[]; jump?: string };

// Where a list lives: the main one, or one path of a branching step.
export type ChainRef = 'root' | { key: string; slot: ConnectionType };

export const refToParam = (r: ChainRef) => (r === 'root' ? 'root' : `${r.key}:${r.slot}`);
export const paramToRef = (s: string): ChainRef => {
  if (s === 'root') return 'root';
  const i = s.lastIndexOf(':');
  return { key: s.slice(0, i), slot: s.slice(i + 1) as ConnectionType };
};

// The paths a step opens, or null when it simply continues.
export function slots(n: Pick<Node, 'type' | 'config'>): ConnectionType[] | null {
  if (n.type === 'condition') return ['condition_met', 'condition_not_met'];
  if (n.type === 'wait_for_event' && n.config.timeout) return ['event_received', 'timeout'];
  return null;
}

// ---- Graph to tree and back

export function toTree(a: Pick<Automation, 'steps' | 'connections'>): { root: Chain; dropped: number } {
  const byKey = new Map(a.steps.map((s) => [s.key, s]));
  const placed = new Set<string>();
  const out = (key: string) => a.connections.filter((c) => c.from === key);

  const chainFrom = (start: string | undefined): Chain => {
    const steps: Node[] = [];
    let cur = start;
    while (cur) {
      if (placed.has(cur)) return { steps, jump: cur };
      const s = byKey.get(cur);
      if (!s) break;
      placed.add(cur);
      const node: Node = { key: s.key, type: s.type, config: { ...(s.config ?? {}) } };
      steps.push(node);
      const next = out(cur);
      const paths = slots(node);
      if (paths) {
        node.branches = {};
        for (const slot of paths) node.branches[slot] = chainFrom(next.find((c) => c.type === slot)?.to);
        return { steps };
      }
      // A wait without a timeout can only continue on "received".
      cur = (next.find((c) => !c.type || c.type === 'default' || c.type === 'event_received') ?? next[0])?.to;
    }
    return { steps };
  };

  const trigger = a.steps.find((s) => s.type === 'trigger') ?? a.steps[0];
  const root = chainFrom(trigger?.key);
  return { root, dropped: a.steps.filter((s) => !placed.has(s.key)).length };
}

export function toGraph(root: Chain): { steps: AutomationStep[]; connections: AutomationConnection[] } {
  const steps: AutomationStep[] = [];
  const connections: AutomationConnection[] = [];
  const walk = (c: Chain, from?: { key: string; type: ConnectionType }) => {
    let prev = from;
    for (const n of c.steps) {
      if (prev) connections.push(link(prev, n.key));
      steps.push({ key: n.key, type: n.type, config: n.config });
      const paths = slots(n);
      if (paths) {
        for (const slot of paths) walk(n.branches?.[slot] ?? { steps: [] }, { key: n.key, type: slot });
        return;
      }
      prev = { key: n.key, type: 'default' };
    }
    if (c.jump && prev) connections.push(link(prev, c.jump));
  };
  walk(root);
  return { steps, connections };
}

const link = (from: { key: string; type: ConnectionType }, to: string): AutomationConnection =>
  from.type === 'default' ? { from: from.key, to } : { from: from.key, to, type: from.type };

// ---- Lookups

export function findChain(root: Chain, ref: ChainRef): Chain | undefined {
  if (ref === 'root') return root;
  return find(root, ref.key)?.node.branches?.[ref.slot];
}

export function find(c: Chain, key: string): { chain: Chain; index: number; node: Node } | undefined {
  for (let i = 0; i < c.steps.length; i++) {
    const n = c.steps[i];
    if (n.key === key) return { chain: c, index: i, node: n };
    for (const b of Object.values(n.branches ?? {})) {
      const hit = b && find(b, key);
      if (hit) return hit;
    }
  }
  return undefined;
}

export function allNodes(c: Chain): Node[] {
  return c.steps.flatMap((n) => [n, ...Object.values(n.branches ?? {}).flatMap((b) => (b ? allNodes(b) : []))]);
}

export function newKey(root: Chain, type: StepType) {
  const taken = new Set(allNodes(root).map((n) => n.key));
  let i = 1;
  while (taken.has(`${type}_${i}`)) i++;
  return `${type}_${i}`;
}

// ---- Edits. All return a new tree; the input is never changed.

const clone = (c: Chain): Chain => structuredClone(c);

// A branching step goes last in its list: what came after it moves into its first path.
export function insert(root: Chain, ref: ChainRef, index: number, node: Node): Chain {
  const next = clone(root);
  const c = findChain(next, ref);
  if (!c) return root;
  const paths = slots(node);
  if (paths) {
    const rest: Chain = { steps: c.steps.slice(index), jump: c.jump };
    node.branches = Object.fromEntries(paths.map((s, i) => [s, i === 0 ? rest : { steps: [] }]));
    c.steps = [...c.steps.slice(0, index), node];
    c.jump = undefined;
  } else {
    c.steps.splice(index, 0, node);
  }
  return next;
}

// Replaces a step's config. A wait that gains a timeout starts branching (what followed becomes the
// "received" path); one that loses it continues with its "received" path and drops the timeout path.
export function update(root: Chain, key: string, config: Record<string, any>): Chain {
  const next = clone(root);
  const hit = find(next, key);
  if (!hit) return root;
  const { chain, index, node } = hit;
  const was = slots(node);
  node.config = config;
  const now = slots(node);
  if (!was && now) {
    const rest: Chain = { steps: chain.steps.slice(index + 1), jump: chain.jump };
    node.branches = Object.fromEntries(now.map((s, i) => [s, i === 0 ? rest : { steps: [] }]));
    chain.steps = chain.steps.slice(0, index + 1);
    chain.jump = undefined;
  } else if (was && !now) {
    const keep = node.branches?.[was[0]] ?? { steps: [] };
    node.branches = undefined;
    chain.steps = [...chain.steps.slice(0, index + 1), ...keep.steps];
    chain.jump = keep.jump;
  }
  return next;
}

// Removing a branching step keeps its first path in its place and drops the others.
export function remove(root: Chain, key: string): Chain {
  const next = clone(root);
  const hit = find(next, key);
  if (!hit || hit.node.type === 'trigger') return root;
  const { chain, index, node } = hit;
  const paths = slots(node);
  if (paths) {
    const keep = node.branches?.[paths[0]] ?? { steps: [] };
    chain.steps = [...chain.steps.slice(0, index), ...keep.steps];
    chain.jump = keep.jump;
  } else {
    chain.steps.splice(index, 1);
  }
  // A join that pointed at a removed step would leave a dangling connection.
  const keepKeys = new Set(allNodes(next).map((n) => n.key));
  const fix = (c: Chain) => {
    if (c.jump && !keepKeys.has(c.jump)) c.jump = undefined;
    c.steps.forEach((n) => Object.values(n.branches ?? {}).forEach((b) => b && fix(b)));
  };
  fix(next);
  return next;
}

// Steps lost if this one is removed: every path but the first.
export function removedWith(node: Node): number {
  const paths = slots(node);
  if (!paths) return 0;
  return paths.slice(1).reduce((n, s) => n + allNodes(node.branches?.[s] ?? { steps: [] }).length, 0);
}

// Swaps a step with its neighbour. Branching steps and the trigger stay where they are.
export function canMove(root: Chain, key: string, dir: -1 | 1) {
  const hit = find(root, key);
  if (!hit) return false;
  const other = hit.chain.steps[hit.index + dir];
  const fixed = (n: Node) => n.type === 'trigger' || !!slots(n);
  return !!other && !fixed(hit.node) && !fixed(other);
}

export function move(root: Chain, key: string, dir: -1 | 1): Chain {
  if (!canMove(root, key, dir)) return root;
  const next = clone(root);
  const { chain, index } = find(next, key)!;
  [chain.steps[index], chain.steps[index + dir]] = [chain.steps[index + dir], chain.steps[index]];
  return next;
}

// ---- Durations: Resend takes natural language ("3 days"), up to 30 days.

export const UNITS = ['minutes', 'hours', 'days'] as const;
export type Unit = (typeof UNITS)[number];
const SINGULAR: Record<Unit, string> = { minutes: 'minute', hours: 'hour', days: 'day' };
const MINUTES: Record<Unit, number> = { minutes: 1, hours: 60, days: 1440 };

export function parseDuration(s: string | undefined): { n: string; unit: Unit } | null {
  const m = /^\s*(\d+)\s*(minute|min|hour|hr|day|week)s?\s*$/i.exec(s ?? '');
  if (!m) return null;
  const u = m[2].toLowerCase();
  if (u === 'week') return { n: String(Number(m[1]) * 7), unit: 'days' };
  return { n: m[1], unit: u.startsWith('min') ? 'minutes' : u.startsWith('h') ? 'hours' : 'days' };
}

export const formatDurationSpec = (n: number, unit: Unit) => `${n} ${n === 1 ? SINGULAR[unit] : unit}`;

export const durationOk = (n: number, unit: Unit) => Number.isInteger(n) && n > 0 && n * MINUTES[unit] <= 30 * 1440;

// ---- Rules (condition and wait filter)

export type Rule = { type: 'rule'; field: string; operator: string; value?: unknown };
export type Group = { type: 'and' | 'or'; rules: (Rule | Group)[] };

export const OPERATORS = [
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'contains',
  'starts_with',
  'ends_with',
  'exists',
  'is_empty',
] as const;

export const needsValue = (op: string) => op !== 'exists' && op !== 'is_empty';

// Flat groups and single rules are edited as a list; anything nested falls back to JSON.
export function isFlat(r: unknown): boolean {
  if (!r || typeof r !== 'object') return true;
  const x = r as { type?: string; rules?: unknown[] };
  if (x.type === 'and' || x.type === 'or')
    return (x.rules ?? []).every((y) => (y as { type?: string })?.type === 'rule');
  return true;
}

// A set value: fixed, or read from data with a path ({ var: "event.x" }, not an empty one).
export function valueOk(v: unknown): boolean {
  if (v === undefined || v === '') return false;
  if (v && typeof v === 'object' && 'var' in v) return !!String((v as { var: unknown }).var ?? '').trim();
  return true;
}

export function ruleOk(r: unknown): boolean {
  if (!r || typeof r !== 'object') return false;
  const x = r as { type?: string; field?: string; operator?: string; value?: unknown; rules?: unknown[] };
  if (x.type === 'and' || x.type === 'or') return !!x.rules?.length && x.rules.every(ruleOk);
  if (x.type !== 'rule' || !x.field?.trim() || !x.operator) return false;
  return !needsValue(x.operator) || valueOk(x.value);
}

// ---- What a step still needs before the automation can be saved

export function stepOk(n: Pick<Node, 'type' | 'config'>): boolean {
  const c = n.config;
  switch (n.type) {
    case 'trigger':
      return !!String(c.event_name ?? '').trim();
    case 'delay':
      return !!String(c.duration ?? '').trim();
    case 'wait_for_event':
      return !!String(c.event_name ?? '').trim() && (c.filter_rule == null || ruleOk(c.filter_rule));
    case 'condition':
      return ruleOk(c);
    case 'send_email':
      return !!c.template?.id && Object.values(c.template.variables ?? {}).every(valueOk);
    case 'add_to_segment':
      return !!c.segment_id;
    case 'contact_update': {
      const set = [
        ...['first_name', 'last_name', 'unsubscribed'].filter((k) => k in c).map((k) => c[k]),
        ...Object.values(c.properties ?? {}),
      ];
      return set.length > 0 && set.every(valueOk);
    }
    default:
      return true;
  }
}

export const STEP_TYPES: StepType[] = [
  'send_email',
  'delay',
  'wait_for_event',
  'condition',
  'add_to_segment',
  'contact_update',
  'contact_delete',
];

export function defaultConfig(type: StepType): Record<string, any> {
  switch (type) {
    case 'trigger':
    case 'wait_for_event':
      return { event_name: '' };
    case 'delay':
      return { duration: '1 day' };
    case 'condition':
      return { type: 'rule', field: '', operator: 'eq', value: '' };
    case 'send_email':
      return { template: { id: '' } };
    default:
      return {};
  }
}
