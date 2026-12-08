// Seeded fake data for the fake Resend API (server.mjs). The same seed always gives the same account, so a
// request count measured today can be compared with one measured after a change.

export const DAY = 86_400_000;
export const HOUR = 3_600_000;

// mulberry32: small, fast, good enough for test data.
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min, max) => min + Math.floor(next() * (max - min + 1));
  const pick = (arr) => arr[Math.floor(next() * arr.length)];
  const chance = (p) => next() < p;
  const uuid = () => {
    const h = () => Math.floor(next() * 0x10000).toString(16).padStart(4, '0');
    return `${h()}${h()}-${h()}-4${h().slice(1)}-${(8 + int(0, 3)).toString(16)}${h().slice(1)}-${h()}${h()}${h()}`;
  };
  return { next, int, pick, chance, uuid };
}

// Resend's own date format: "2026-12-08 13:04:22.123456+00".
// Inboxes (still in beta) answer in plain ISO 8601, unlike the rest of the API.
export const iso = (ms) => new Date(ms).toISOString();

export function fmt(ms) {
  const iso = new Date(ms).toISOString(); // 2026-12-08T13:04:22.123Z
  return `${iso.slice(0, 10)} ${iso.slice(11, 23)}456+00`;
}

const FIRST = [
  'Ana', 'Bruno', 'Carla', 'Diego', 'Eduarda', 'Felipe', 'Gabriela', 'Heitor', 'Isabela', 'João', 'Karina',
  'Lucas', 'Mariana', 'Nicolas', 'Olívia', 'Pedro', 'Rafaela', 'Samuel', 'Tânia', 'Vinícius', 'Yasmin',
  'Emma', 'Liam', 'Noah', 'Ava', 'Mia', 'Ethan', 'Sofia', 'Chloé', 'Zoë', 'Łukasz', 'Søren', 'Ngozi',
  'Hiroshi', 'Mei', 'Aarav', 'Fatima', 'Omar', 'Ingrid', 'Mateus',
];
const LAST = [
  'Silva', 'Souza', 'Oliveira', 'Santos', 'Pereira', 'Costa', 'Rodrigues', 'Almeida', 'Nascimento', 'Lima',
  'Araújo', 'Fernandes', 'Carvalho', 'Gomes', 'Martins', 'Rocha', 'Ribeiro', 'Smith', 'Johnson', 'Müller',
  'García', 'Rossi', 'Tanaka', 'Kowalski', 'O’Brien', 'Nguyen', 'van der Berg', 'Andrade-Montenegro',
];
// Only reserved names (RFC 2606 and 6761): no generated address can belong to a real person.
const MAIL_HOSTS = ['example.com', 'example.org', 'example.net', 'mail.example', 'correio.test', 'empresa.example', 'cliente.test'];
const SUBJECTS = [
  'Confirme seu email', 'Seu código de acesso: {n}', 'Recibo do pedido #{n}', 'Redefinir senha',
  'Bem-vindo ao Acme', 'Sua fatura de dezembro', 'Novo login detectado', 'Your weekly report',
  'Invitation to join the team', 'Payment failed for invoice #{n}', 'Lembrete: sua assinatura vence amanhã',
  'Pedido enviado 📦', 'Atualização dos termos de uso',
  'Um assunto propositalmente muito longo para testar truncamento em listas densas, quebra de linha e o layout do detalhe quando o texto não cabe',
];
const EVENTS_WEIGHTED = [
  ['delivered', 55], ['opened', 18], ['clicked', 8], ['sent', 4], ['bounced', 5], ['complained', 1],
  ['delivery_delayed', 2], ['failed', 1], ['suppressed', 2], ['queued', 1], ['scheduled', 2], ['canceled', 1],
];
const TAG_NAMES = ['category', 'env', 'tenant', 'campaign'];
const TAG_VALUES = ['transactional', 'prod', 'acme', 'black_friday', 'onboarding', 'staging'];

function weighted(r, pairs) {
  const total = pairs.reduce((s, [, w]) => s + w, 0);
  let x = r.next() * total;
  for (const [v, w] of pairs) if ((x -= w) < 0) return v;
  return pairs[0][0];
}

// Newer items are denser: most of an account's activity is recent.
const recent = (r, now, spanDays) => now - Math.floor(Math.pow(r.next(), 2) * spanDays * DAY);

// The sender brand of a team. The demo teams (demo.mjs) bring their own.
const BRAND = { name: 'Acme', domain: 'acme.example', domains: null };

export const htmlBody = (title, para, brand = BRAND, cta = 'Abrir o painel') =>
  `<!doctype html><html><body style="font-family:system-ui;padding:24px"><h1>${title}</h1><p>${para}</p>` +
  `<p><a href="https://${brand.domain}/app">${cta}</a></p><p style="color:#888;font-size:12px">${brand.name} · Rua Exemplo, 100</p></body></html>`;

// How many of each thing a team has, at scale 1.
const VOLUME = {
  domains: 32, emails: 2000, received: 300, contacts: 5000, suppressions: 500, broadcasts: 60, templates: 120,
  automations: 40, segments: 12, topics: 8, properties: 6, imports: 10, events: 10, webhooks: 4,
  webhookEvents: 300, logs: 1500, apiKeys: 15, inboxes: 3, threads: 400, grants: 5,
};

export function buildTeam({ id, name, scale, seed, scope = 'full_access', now = Date.now(), brand = BRAND }) {
  const r = rng(seed);
  const body = (title, para) => htmlBody(title, para, brand);
  const n = (k) => Math.round(VOLUME[k] * scale);
  const counts = Object.fromEntries(Object.keys(VOLUME).map((k) => [k, n(k)]));
  // A team with any data has at least one domain and one of the short lists, so screens are not empty.
  if (scale > 0) for (const k of ['domains', 'segments', 'topics', 'webhooks', 'inboxes', 'apiKeys']) counts[k] ||= 1;

  const t = { id, name, scope, scale, seed, metricsBase: scale > 0 ? 400 * Math.max(scale, 0.05) : 0 };

  // ---- Domains: mostly verified, with every other status represented.
  const domainStatuses = ['pending', 'failed', 'partially_verified', 'not_started', 'temporary_failure', 'partially_failed'];
  const brandDomains = brand.domains ?? [];
  t.domains = Array.from({ length: brand.domains ? brandDomains.length : counts.domains }, (_, i) => {
    const status = brand.domains ? brandDomains[i].status : i <= domainStatuses.length && i > 0 ? domainStatuses[i - 1] : 'verified';
    const base = brand.domains ? brandDomains[i].name : i === 0 ? brand.domain : `${r.pick(['mail', 'news', 'app', 'notify', 'tx', 'mkt'])}${i}.${r.pick(['acme.example', 'acme-br.example', 'exemplo.test', 'loja-muito-longa-de-teste.example'])}`;
    return {
      id: r.uuid(), name: base, status, created_at: fmt(recent(r, now, 400)), region: r.pick(['us-east-1', 'sa-east-1', 'eu-west-1']),
      open_tracking: i % 3 === 0, click_tracking: i % 2 === 0, tls: 'opportunistic',
      tracking_subdomain: i % 3 === 0 ? 'links' : undefined,
      capabilities: { sending: 'enabled', receiving: i < 3 ? 'enabled' : 'disabled' },
    };
  });
  const domainName = () => (t.domains.length ? r.pick(t.domains.filter((d) => d.status === 'verified')).name : brand.domain);

  const person = () => {
    const first = r.pick(FIRST);
    const last = r.pick(LAST);
    const local = `${first}.${last}`.normalize('NFD').replace(/[^\w.]/g, '').toLowerCase();
    return { first, last, email: `${local}${r.int(1, 999)}@${r.pick(MAIL_HOSTS)}` };
  };

  // ---- Sent emails, newest first.
  t.emails = Array.from({ length: counts.emails }, () => {
    const p = person();
    const ev = weighted(r, EVENTS_WEIGHTED);
    const created = recent(r, now, 30);
    const subject = r.pick(SUBJECTS).replace('{n}', String(r.int(1000, 999999)));
    return {
      id: r.uuid(), to: r.chance(0.05) ? [p.email, person().email, person().email] : [p.email],
      from: `${brand.name} <no-reply@${domainName()}>`, created_at: fmt(created), subject,
      cc: r.chance(0.05) ? [person().email] : null, bcc: null, reply_to: r.chance(0.2) ? [`suporte@${brand.domain}`] : null,
      last_event: ev, scheduled_at: ev === 'scheduled' ? fmt(now + r.int(1, 72) * HOUR) : null,
      html: body(subject, `Olá ${p.first}, esta é uma mensagem de teste gerada pela Resend falsa.`),
      text: `Olá ${p.first}, esta é uma mensagem de teste gerada pela Resend falsa.`,
      tags: r.chance(0.6) ? [{ name: r.pick(TAG_NAMES), value: r.pick(TAG_VALUES) }] : [],
      attachments: r.chance(0.08) ? [{ id: r.uuid(), filename: r.pick(['fatura.pdf', 'recibo.pdf', 'relatorio-anual-2026.xlsx']), size: r.int(20_000, 4_000_000), content_type: 'application/pdf', content_disposition: 'attachment' }] : [],
      _t: created,
    };
  }).sort((a, b) => b._t - a._t);

  // ---- Received emails (receiving domain, outside Inboxes).
  t.received = Array.from({ length: counts.received }, () => {
    const p = person();
    const created = recent(r, now, 60);
    const subject = r.pick(['Re: Recibo do pedido', 'Dúvida sobre a fatura', 'Out of office', 'Fwd: contrato', 'Problema no login', 'Parceria']);
    const atts = r.chance(0.2) ? [{ id: r.uuid(), filename: 'anexo.pdf', content_type: 'application/pdf', content_disposition: 'attachment', content_id: null, size: r.int(10_000, 2_000_000) }] : [];
    return {
      id: r.uuid(), to: [`suporte@${t.domains[0]?.name ?? brand.domain}`], from: `${p.first} ${p.last} <${p.email}>`,
      created_at: fmt(created), subject, cc: [], bcc: [], reply_to: [], message_id: `<${r.uuid()}@${p.email.split('@')[1]}>`,
      attachments: atts, html: body(subject, 'Mensagem recebida de teste.'), text: 'Mensagem recebida de teste.',
      headers: { 'x-mailer': 'Fake', 'message-id': `<${r.uuid()}@mail>` },
      authentication: { spf: r.pick(['pass', 'pass', 'fail', 'gray']), dkim: r.pick(['pass', 'pass', 'fail']), dmarc: r.pick(['pass', 'fail', 'unknown']) },
      _t: created,
    };
  }).sort((a, b) => b._t - a._t);

  // ---- Audience.
  t.segments = Array.from({ length: counts.segments }, (_, i) => ({
    id: r.uuid(), name: i === 0 ? 'Todos os clientes' : `${r.pick(['Clientes', 'Leads', 'Beta', 'Newsletter', 'Inativos', 'VIP'])} ${i}`,
    created_at: fmt(recent(r, now, 300)),
  }));
  t.topics = Array.from({ length: counts.topics }, (_, i) => ({
    id: r.uuid(), name: ['Novidades', 'Promoções', 'Changelog', 'Eventos', 'Dicas', 'Pesquisas', 'Segurança', 'Parceiros'][i % 8],
    description: r.chance(0.5) ? 'Emails sobre esse assunto, no máximo uma vez por semana.' : null,
    default_subscription: r.chance(0.7) ? 'opt_in' : 'opt_out', visibility: r.pick(['public', 'private']), created_at: fmt(recent(r, now, 300)),
  }));
  t.properties = Array.from({ length: counts.properties }, (_, i) => ({
    id: r.uuid(), key: ['plan', 'company', 'country', 'seats', 'signup_source', 'mrr'][i % 6],
    type: [0, 1, 2, 4].includes(i % 6) ? 'string' : 'number', fallback_value: null, created_at: fmt(recent(r, now, 200)),
  }));
  t.contacts = Array.from({ length: counts.contacts }, () => {
    const p = person();
    const created = recent(r, now, 365);
    const props = {};
    for (const pr of t.properties) if (r.chance(0.4)) props[pr.key] = { value: pr.type === 'number' ? r.int(1, 500) : r.pick(['pro', 'free', 'BR', 'US', 'Acme Ltda']), type: pr.type };
    return {
      id: r.uuid(), email: p.email, first_name: r.chance(0.85) ? p.first : null, last_name: r.chance(0.7) ? p.last : null,
      created_at: fmt(created), unsubscribed: r.chance(0.06), properties: props,
      segments: t.segments.filter(() => r.chance(0.3)).map((s) => s.id),
      topics: Object.fromEntries(t.topics.filter(() => r.chance(0.3)).map((tp) => [tp.id, r.pick(['opt_in', 'opt_out'])])),
      _t: created,
    };
  }).sort((a, b) => b._t - a._t);
  t.suppressions = Array.from({ length: counts.suppressions }, () => {
    const created = recent(r, now, 180);
    return { id: r.uuid(), email: person().email, origin: weighted(r, [['bounce', 70], ['complaint', 10], ['manual', 20]]), source_id: r.chance(0.7) ? r.uuid() : null, created_at: fmt(created), _t: created };
  }).sort((a, b) => b._t - a._t);
  t.imports = Array.from({ length: counts.imports }, (_, i) => {
    const created = recent(r, now, 120);
    const status = i === 0 ? 'in_progress' : i === 1 ? 'failed' : 'completed';
    const total = r.int(50, 20000);
    return { object: 'contact_import', id: r.uuid(), status, created_at: fmt(created), completed_at: status === 'completed' ? fmt(Math.min(now, created + 60_000)) : null, counts: status === 'completed' ? { total, created: Math.round(total * 0.8), updated: Math.round(total * 0.15), skipped: Math.round(total * 0.04), failed: total - Math.round(total * 0.8) - Math.round(total * 0.15) - Math.round(total * 0.04) } : null, _t: created };
  }).sort((a, b) => b._t - a._t);

  // ---- Sending.
  const bStatuses = [['sent', 60], ['draft', 15], ['scheduled', 8], ['sending', 3], ['canceled', 5], ['queued', 2]];
  t.broadcasts = Array.from({ length: counts.broadcasts }, () => {
    const created = recent(r, now, 365);
    const status = weighted(r, bStatuses);
    const subject = r.pick(['Novidades de dezembro', 'Black Friday: 40% off', 'Changelog 2.4', 'Convite: webinar', 'Pesquisa rápida']);
    return {
      id: r.uuid(), name: r.chance(0.9) ? subject : null, segment_id: t.segments.length ? r.pick(t.segments).id : null, status,
      created_at: fmt(created), scheduled_at: status === 'scheduled' ? fmt(now + r.int(1, 240) * HOUR) : null,
      sent_at: status === 'sent' ? fmt(Math.min(now, created + HOUR)) : null, from: `${brand.name} <news@${domainName()}>`, subject,
      reply_to: null, preview_text: 'Uma prévia curta do conteúdo.', html: body(subject, 'Conteúdo do broadcast de teste.'), text: 'Conteúdo do broadcast de teste.',
      topic_id: t.topics.length && r.chance(0.5) ? r.pick(t.topics).id : null, _t: created,
    };
  }).sort((a, b) => b._t - a._t);
  t.templates = Array.from({ length: counts.templates }, (_, i) => {
    const created = recent(r, now, 365);
    const published = r.chance(0.75);
    return {
      id: r.uuid(), name: `${r.pick(['Boas-vindas', 'Recibo', 'Redefinir senha', 'Convite', 'Fatura', 'Alerta de login'])} v${i + 1}`,
      alias: r.chance(0.5) ? `tpl-${i + 1}` : null, status: published ? 'published' : 'draft', published_at: published ? fmt(Math.min(now, created + DAY)) : null,
      created_at: fmt(created), updated_at: fmt(Math.min(now, created + DAY)), from: `${brand.name} <no-reply@${domainName()}>`, subject: 'Olá {{{FIRST_NAME}}}',
      html: body('Olá {{{FIRST_NAME}}}', 'Template de teste.'), text: null, reply_to: null, has_unpublished_versions: r.chance(0.2),
      variables: [{ id: r.uuid(), key: 'FIRST_NAME', type: 'string', fallback_value: 'cliente' }], _t: created,
    };
  }).sort((a, b) => b._t - a._t);

  // ---- Automations and events.
  t.events = Array.from({ length: counts.events }, (_, i) => {
    const created = recent(r, now, 200);
    return { id: r.uuid(), name: ['user.signed_up', 'order.paid', 'trial.ending', 'cart.abandoned', 'plan.upgraded', 'user.inactive', 'invoice.failed', 'demo.booked', 'nps.answered', 'seat.added'][i % 10] + (i >= 10 ? `_${i}` : ''), schema: r.chance(0.6) ? { plan: 'string', amount: 'number' } : null, created_at: fmt(created), updated_at: fmt(created), _t: created };
  });
  const runStatuses = [['completed', 70], ['running', 8], ['failed', 6], ['cancelled', 4], ['waiting', 8], ['skipped', 4]];
  t.automations = Array.from({ length: counts.automations }, (_, i) => {
    const created = recent(r, now, 300);
    const runs = Array.from({ length: r.int(0, 120) }, () => {
      const rc = recent(r, now, 60);
      const status = weighted(r, runStatuses);
      return { id: r.uuid(), status, started_at: fmt(rc), completed_at: ['completed', 'failed', 'cancelled', 'skipped'].includes(status) ? fmt(Math.min(now, rc + r.int(1, 3000) * 1000)) : null, created_at: fmt(rc), _t: rc };
    }).sort((a, b) => b._t - a._t);
    const trigger = t.events.length ? r.pick(t.events).name : 'user.signed_up';
    return {
      id: r.uuid(), name: `${r.pick(['Onboarding', 'Recuperar carrinho', 'Fim do teste', 'Reativação', 'Pós-compra'])} ${i + 1}`,
      status: r.chance(0.6) ? 'enabled' : 'disabled', created_at: fmt(created), updated_at: fmt(Math.min(now, created + DAY)),
      steps: [
        { key: 'trigger', type: 'trigger', config: { event: trigger } },
        { key: 'wait', type: 'delay', config: { duration: '1 day' } },
        { key: 'send', type: 'send_email', config: { template: { id: t.templates[0]?.id ?? 'tpl' }, from: `${brand.name} <no-reply@${brand.domain}>`, subject: 'Oi' } },
      ],
      connections: [{ from: 'trigger', to: 'wait', type: 'default' }, { from: 'wait', to: 'send', type: 'default' }],
      runs, _t: created,
    };
  }).sort((a, b) => b._t - a._t);

  // ---- Webhooks with delivery history.
  const eventTypes = ['email.sent', 'email.delivered', 'email.bounced', 'email.complained', 'email.opened', 'email.clicked', 'domain.updated', 'inbox.email.received'];
  t.webhooks = Array.from({ length: counts.webhooks }, (_, i) => {
    const created = recent(r, now, 300);
    const events = Array.from({ length: i === 0 ? counts.webhookEvents : Math.round(counts.webhookEvents / 10) }, () => {
      const ec = recent(r, now, 30);
      const status = weighted(r, [['success', 85], ['failed', 8], ['attempting', 4], ['pending', 3]]);
      const type = r.pick(eventTypes);
      const tries = status === 'success' ? r.int(1, 2) : r.int(1, 5);
      const attempts = Array.from({ length: tries }, (_, k) => ({
        id: r.uuid(), http_status_code: status === 'success' && k === tries - 1 ? 200 : r.pick([500, 502, 503, 404, null]),
        response: r.chance(0.5) ? '{"ok":false,"error":"upstream timeout"}' : null, sent_at: fmt(Math.min(now, ec + k * 60_000)),
      }));
      return { id: r.uuid(), type, created_at: fmt(ec), status, next_attempt_at: status === 'attempting' ? fmt(now + 600_000) : null, payload: { type, created_at: new Date(ec).toISOString(), data: { email_id: t.emails[0]?.id ?? r.uuid() } }, attempts, _t: ec };
    }).sort((a, b) => b._t - a._t);
    return {
      id: r.uuid(), created_at: fmt(created), status: i === counts.webhooks - 1 && i > 0 ? 'disabled' : 'enabled',
      endpoint: i === 0 ? `https://api.${brand.domain}/webhooks/resend` : `https://hooks${i}.exemplo.test/resend`,
      events: eventTypes.slice(0, r.int(2, eventTypes.length)), signing_secret: `whsec_${r.uuid().replace(/-/g, '')}`, deliveries: events, _t: created,
    };
  });

  // ---- Request logs.
  const logEndpoints = [['POST', '/emails', 200], ['POST', '/emails', 422], ['GET', '/emails', 200], ['POST', '/emails/batch', 200], ['GET', '/domains', 200], ['POST', '/contacts', 201], ['POST', '/emails', 429], ['DELETE', '/contacts/abc', 404]];
  t.logs = Array.from({ length: counts.logs }, () => {
    const created = recent(r, now, 14);
    const [method, endpoint, response_status] = weighted(r, logEndpoints.map((e, i) => [e, i === 0 ? 60 : 6]));
    return { id: r.uuid(), created_at: fmt(created), endpoint, method, response_status, user_agent: r.pick(['resend-node:6.1.0', 'resend-python:2.4.0', null, 're-app/1.0.0']), request_body: { to: `x@${brand.domain}`, subject: 'teste' }, response_body: response_status < 300 ? { id: r.uuid() } : { name: 'validation_error', message: 'Invalid `to` field.' }, _t: created };
  }).sort((a, b) => b._t - a._t);

  t.apiKeys = Array.from({ length: counts.apiKeys }, (_, i) => ({
    id: r.uuid(), name: i === 0 ? 'Production' : `${r.pick(['staging', 'ci', 'worker', 'zapier', 'local'])}-${i}`,
    created_at: fmt(recent(r, now, 500)), last_used_at: r.chance(0.7) ? fmt(recent(r, now, 30)) : null,
  }));
  t.grants = Array.from({ length: counts.grants }, (_, i) => ({
    id: r.uuid(), client_id: i === 0 ? 'https://tryre.dev/oauth/client.json' : r.uuid(), scopes: ['full_access'], resource: null,
    created_at: fmt(recent(r, now, 200)), revoked_at: i === counts.grants - 1 && i > 0 ? fmt(now - DAY) : null, revoked_reason: i === counts.grants - 1 && i > 0 ? 'user_revoked' : null,
    client: { name: ['re:', 'Raycast', 'Pop', 'Zapier', 'n8n'][i % 5], logo_uri: null },
  }));

  // ---- Inboxes, threads and their emails.
  const labelColors = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'gray'];
  t.inboxes = Array.from({ length: counts.inboxes }, (_, i) => {
    const address = `${['suporte', 'vendas', 'contato'][i % 3]}@${t.domains[0]?.name ?? brand.domain}`;
    const labels = ['Bug', 'Feedback', 'Parceria', 'Urgente', 'Financeiro'].map((name, k) => ({ id: r.uuid(), name, color: labelColors[k], created_at: iso(now - 90 * DAY) }));
    const threadCount = i === 0 ? counts.threads : Math.round(counts.threads / 8);
    const threads = Array.from({ length: threadCount }, () => {
      const p = person();
      const received = recent(r, now, 90);
      const subject = r.pick(['Não consigo fazer login', 'Proposta de parceria', 'Cobrança duplicada', 'Sugestão: modo escuro', 'Re: pedido #4821', 'Integração com webhook falhando', 'Obrigado!']);
      // The last message lands at `received`; earlier ones an hour apart before it.
      const n = r.int(1, 6);
      const emails = Array.from({ length: n }, (_, k) => {
        const inbound = k % 2 === 0;
        return {
          id: r.uuid(), direction: inbound ? 'inbound' : 'outbound', from: inbound ? `${p.first} ${p.last} <${p.email}>` : address,
          to: inbound ? [address] : [p.email], cc: [], reply_to: [], subject: k === 0 ? subject : `Re: ${subject}`,
          html: body(k === 0 ? subject : `Re: ${subject}`, 'Corpo da mensagem de teste da thread.'), text: 'Corpo da mensagem de teste da thread.',
          attachments: r.chance(0.1) ? [{ id: r.uuid(), filename: 'print.png', size: r.int(30_000, 900_000) }] : [],
          read: true, received_at: iso(received - (n - 1 - k) * HOUR),
        };
      });
      const read = r.chance(0.7);
      if (!read) emails[emails.length - 1].read = false;
      return {
        id: r.uuid(), subject, from: `${p.first} ${p.last} <${p.email}>`, to: [address], cc: [],
        labels: labels.filter(() => r.chance(0.15)).map(({ id: lid, name: ln, color }) => ({ id: lid, name: ln, color })),
        email_count: emails.length, has_attachment: emails.some((e) => e.attachments.length), has_draft: false, read,
        received_at: emails.at(-1).received_at, folder: weighted(r, [['inbox', 70], ['archive', 15], ['sent', 8], ['spam', 4], ['trash', 3]]),
        emails, _t: received,
      };
    }).sort((a, b) => b._t - a._t);
    return {
      id: r.uuid(), name: ['Suporte', 'Vendas', 'Pessoal'][i % 3], email_address: address, from_name: brand.name,
      created_at: iso(now - 120 * DAY), domain_id: t.domains[0]?.id, receiving_address: null,
      labels, threads, drafts: [], agent: { object: 'inbox_agent', instructions: null, tone: null, actions: [] },
    };
  });

  return t;
}

// The teams the fake sign-in page offers. Each one tests something different.
export function buildTeams(scale = 1, seed = 42) {
  return [
    buildTeam({ id: 'team_volume', name: 'Volume (5 mil contatos)', scale, seed }),
    buildTeam({ id: 'team_small', name: 'Pequeno', scale: 0.02, seed: seed + 1 }),
    buildTeam({ id: 'team_empty', name: 'Vazio', scale: 0, seed: seed + 2 }),
    buildTeam({ id: 'team_send', name: 'Só envio', scale: 0.02, seed: seed + 3, scope: 'emails:send' }),
  ];
}
