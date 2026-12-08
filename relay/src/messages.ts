// Push text per locale. One push per flush: a single item reads as itself, several of one kind are
// counted, and a mix (typically the do-not-disturb digest) becomes a summary.

export type Kind =
  | 'bounce'
  | 'complaint'
  | 'failed'
  | 'received'
  | 'domain'
  | 'threshold'
  | 'delayed'
  | 'suppressed'
  | 'domainDeleted'
  | 'assigned';

export type Item = { kind: Kind; data: Record<string, unknown> };

type Lang = 'pt' | 'en';
export const langOf = (locale: string): Lang => (locale.toLowerCase().startsWith('pt') ? 'pt' : 'en');

const s = (v: unknown) => (typeof v === 'string' ? v : Array.isArray(v) ? String(v[0] ?? '') : '');

// "Ana Lima <ana@x.com>" → "Ana Lima"; a bare address stays as is.
const who = (v: unknown) => {
  const raw = s(v);
  const m = raw.match(/^\s*"?([^"<]+?)"?\s*<[^>]+>/);
  return m?.[1] ?? raw;
};

const T = {
  pt: {
    bounce: ['Bounce', (d: any) => `${s(d.to)} rejeitou "${s(d.subject)}"`],
    complaint: ['Marcado como spam', (d: any) => `${s(d.to)} marcou "${s(d.subject)}" como spam`],
    failed: ['Falha no envio', (d: any) => `"${s(d.subject)}" para ${s(d.to)} não saiu`],
    received: ['Email recebido', (d: any) => `${who(d.from)} escreveu para ${s(d.to)}: "${s(d.subject)}"`],
    domain: ['Domínio alterado', (d: any) => `${s(d.name)} agora está ${statusPt(s(d.status))}`],
    delayed: ['Entrega atrasada', (d: any) => `"${s(d.subject)}" para ${s(d.to)} ainda não foi entregue`],
    suppressed: ['Envio suprimido', (d: any) => `${s(d.to)} está na lista de supressão; "${s(d.subject)}" não saiu`],
    domainDeleted: ['Domínio removido', (d: any) => `${s(d.name)} foi removido da conta`],
    assigned: ['Conversa atribuída', (d: any) => `"${s(d.subject)}" agora é de ${s(d.assignee)}`],
    threshold: [
      'Bounce acima do limite',
      (d: any) => `${d.rate}% de bounce na última hora (${d.bounced} de ${d.sent} envios)`,
    ],
    many: {
      bounce: (n: number) => `${n} bounces`,
      complaint: (n: number) => `${n} marcações de spam`,
      failed: (n: number) => `${n} falhas no envio`,
      received: (n: number) => `${n} emails recebidos`,
      domain: (n: number) => `${n} mudanças de domínio`,
      threshold: (n: number) => `${n} alertas de bounce`,
      delayed: (n: number) => `${n} entregas atrasadas`,
      suppressed: (n: number) => `${n} envios suprimidos`,
      domainDeleted: (n: number) => `${n} domínios removidos`,
      assigned: (n: number) => `${n} conversas atribuídas`,
    },
    latest: (b: string) => `Último: ${b}`,
    digest: 'Resumo do não perturbe',
    alerts: (n: number) => `${n} alertas`,
    test: ['Alerta de teste', 'Os alertas do re: estão chegando neste aparelho.'],
  },
  en: {
    bounce: ['Bounce', (d: any) => `${s(d.to)} rejected "${s(d.subject)}"`],
    complaint: ['Marked as spam', (d: any) => `${s(d.to)} marked "${s(d.subject)}" as spam`],
    failed: ['Send failed', (d: any) => `"${s(d.subject)}" to ${s(d.to)} did not go out`],
    received: ['Email received', (d: any) => `${who(d.from)} wrote to ${s(d.to)}: "${s(d.subject)}"`],
    domain: ['Domain changed', (d: any) => `${s(d.name)} is now ${s(d.status).replace(/_/g, ' ')}`],
    delayed: ['Delivery delayed', (d: any) => `"${s(d.subject)}" to ${s(d.to)} is not delivered yet`],
    suppressed: ['Send suppressed', (d: any) => `${s(d.to)} is on the suppression list; "${s(d.subject)}" did not go out`],
    domainDeleted: ['Domain removed', (d: any) => `${s(d.name)} was removed from the account`],
    assigned: ['Thread assigned', (d: any) => `"${s(d.subject)}" is now ${s(d.assignee)}'s`],
    threshold: [
      'Bounce rate over limit',
      (d: any) => `${d.rate}% bounced in the last hour (${d.bounced} of ${d.sent} sends)`,
    ],
    many: {
      bounce: (n: number) => `${n} bounces`,
      complaint: (n: number) => `${n} spam complaints`,
      failed: (n: number) => `${n} failed sends`,
      received: (n: number) => `${n} emails received`,
      domain: (n: number) => `${n} domain changes`,
      threshold: (n: number) => `${n} bounce alerts`,
      delayed: (n: number) => `${n} delayed deliveries`,
      suppressed: (n: number) => `${n} suppressed sends`,
      domainDeleted: (n: number) => `${n} domains removed`,
      assigned: (n: number) => `${n} threads assigned`,
    },
    latest: (b: string) => `Latest: ${b}`,
    digest: 'Do not disturb summary',
    alerts: (n: number) => `${n} alerts`,
    test: ['Test alert', 're: alerts are reaching this device.'],
  },
} as const;

function statusPt(st: string) {
  const map: Record<string, string> = {
    verified: 'verificado',
    pending: 'verificando',
    failed: 'com falha',
    temporary_failure: 'com falha temporária',
    not_started: 'sem verificação',
    partially_verified: 'parcialmente verificado',
    partially_failed: 'com falha parcial',
  };
  return map[st] ?? st;
}

const ORDER: Kind[] = [
  'threshold',
  'bounce',
  'complaint',
  'failed',
  'suppressed',
  'delayed',
  'received',
  'assigned',
  'domain',
  'domainDeleted',
];

// `held`: the items waited out a do-not-disturb window, so a mix is titled as that window's summary.
export function compose(
  items: Item[],
  locale: string,
  label?: string | null,
  held = false,
): { title: string; body: string } {
  const t = T[langOf(locale)];
  const prefix = (title: string) => (label ? `${title} · ${label}` : title);
  const last = items.at(-1)!;
  const kinds = ORDER.filter((k) => items.some((i) => i.kind === k));
  if (items.length === 1) {
    const [title, body] = t[last.kind];
    return { title: prefix(title), body: body(last.data) };
  }
  if (kinds.length === 1) {
    const [, body] = t[last.kind];
    return { title: prefix(t.many[last.kind](items.length)), body: t.latest(body(last.data)) };
  }
  const counts = kinds.map((k) => {
    const n = items.filter((i) => i.kind === k).length;
    return n === 1 ? t[k][0] : t.many[k](n);
  });
  return { title: prefix(held ? t.digest : t.alerts(items.length)), body: counts.join(' · ') };
}

export function testMessage(locale: string) {
  const [title, body] = T[langOf(locale)].test;
  return { title, body };
}
