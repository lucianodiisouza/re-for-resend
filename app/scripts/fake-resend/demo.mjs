// Demo teams for the store screenshots (design: st-StoreShots). Hand-written content on top of a small
// generated account, in Portuguese and in English. Every address and domain is a reserved name
// (example.com/.org/.net, *.example, *.test: RFC 2606 and 6761), so no screenshot shows a real inbox.
//
// The story the screenshots tell: 3 bounces in the last hour at one customer's domain, a busy overview,
// an inbox with 4 unread threads, a domain still verifying DKIM, and an API key used minutes ago.

import { buildTeam, DAY, fmt, HOUR, htmlBody, iso, rng } from './data.mjs';

const MIN = 60_000;

const BRAND = {
  name: 'Lumen',
  domain: 'lumen.example',
  domains: [
    { name: 'lumen.example', status: 'verified' },
    { name: 'news.lumen.example', status: 'pending' },
    { name: 'app.lumen.example', status: 'verified' },
    { name: 'mail.lumen.example', status: 'verified' },
  ],
};

// The customer whose addresses bounce.
const BOUNCE_DOMAIN = 'atlas.example';

const COPY = {
  pt: {
    name: 'Demo · loja (PT)',
    cta: 'Abrir o painel',
    people: [
      ['Marina', 'Costa'], ['Rafael', 'Souza'], ['Ana', 'Lima'], ['Pedro', 'Alves'], ['Carla', 'Nunes'],
      ['Bruno', 'Tavares'], ['Júlia', 'Prado'], ['Diego', 'Moreira'], ['Beatriz', 'Rocha'], ['Lucas', 'Viana'],
      ['Helena', 'Duarte'], ['Thiago', 'Barros'], ['Sofia', 'Mendes'], ['Gabriel', 'Pires'], ['Lívia', 'Campos'],
    ],
    subjects: [
      'Confirme seu email', 'Seu código de acesso: {n}', 'Recibo do pedido #{n}', 'Redefinir senha',
      'Bem-vindo à Lumen', 'Sua fatura de dezembro', 'Novo login detectado', 'Convite para o time',
      'Seu relatório semanal', 'Pagamento recusado na fatura #{n}',
    ],
    hello: (first) => `Olá ${first}, sua conta na Lumen está pronta. Qualquer dúvida, é só responder este email.`,
    bounces: [['joao', 'Pedido enviado'], ['compras', 'Recibo do pedido #{n}'], ['financeiro', 'Sua fatura de dezembro']],
    inboxes: [['Suporte', 'suporte'], ['Vendas', 'vendas']],
    labels: ['Bug', 'Feedback', 'Parceria', 'Urgente', 'Financeiro'],
    // [from index, subject, minutes ago, unread, label, messages (inbound, outbound…)]
    threads: [
      [0, 'App travando no login (Android 15)', 3, true, 'Bug', ['Desde a atualização de ontem o app fecha logo depois do login. Android 15, Pixel 8. Já reinstalei.']],
      [1, 'Nota fiscal de setembro não chegou', 37, true, 'Financeiro', ['Oi, a nota de setembro não veio para o financeiro. Conseguem reenviar para este endereço?']],
      [2, 'Re: Confirme seu email', 201, true, '', ['O link de confirmação expirou antes de eu abrir. Dá pra mandar outro?']],
      [3, 'Dúvida sobre o plano anual', 389, true, '', ['O plano anual inclui os mesmos limites do mensal? Somos 12 pessoas no time.']],
      [4, 'Obrigada, resolvido', 1520, false, '', ['O acesso voltou a funcionar, obrigado.', 'Que bom. Se acontecer de novo, responda aqui.', 'Combinado, obrigada.']],
      [5, 'Proposta de parceria', 2900, false, 'Parceria', ['Temos uma agência e queremos indicar a Lumen para nossos clientes. Podemos conversar?', 'Claro. Quinta às 15h funciona?']],
      [6, 'Sugestão: exportar em CSV', 4300, false, 'Feedback', ['Seria ótimo exportar os relatórios em CSV.']],
      [7, 'Cobrança duplicada', 5800, false, 'Financeiro', ['Fui cobrado duas vezes em novembro.', 'Estornamos a segunda cobrança. Deve aparecer na fatura em até 5 dias.']],
      [8, 'Integração com webhook falhando', 8600, false, 'Bug', ['O webhook está devolvendo 401 desde segunda.', 'O segredo foi trocado na segunda. Atualize o valor no seu servidor e me avise.']],
      [9, 'Re: pedido #4821', 11500, false, '', ['Chegou certinho, obrigado.']],
    ],
    received: ['Re: Recibo do pedido', 'Dúvida sobre a fatura', 'Ausente até segunda', 'Fwd: contrato'],
    apiKeys: ['Production', 'prod-vercel', 'staging', 'ci-github', 'worker-filas', 'preview'],
    rename: {
      segments: ['Todos os clientes', 'Clientes ativos', 'Teste grátis', 'Newsletter', 'Inativos há 90 dias', 'Plano anual'],
      topics: ['Novidades', 'Promoções', 'Changelog', 'Eventos', 'Dicas', 'Pesquisas', 'Segurança', 'Parceiros'],
      templates: ['Boas-vindas', 'Recibo', 'Redefinir senha', 'Convite', 'Fatura', 'Alerta de login'],
      broadcasts: ['Novidades de dezembro', 'Changelog 2.4', 'Convite: webinar de janeiro', 'Pesquisa rápida', 'Resumo do ano'],
      automations: ['Onboarding', 'Fim do teste', 'Reativação', 'Pós-compra', 'Carrinho abandonado'],
    },
  },
  en: {
    name: 'Demo · store (EN)',
    cta: 'Open the dashboard',
    people: [
      ['Emma', 'Clarke'], ['Ryan', 'Patel'], ['Ana', 'Lima'], ['Peter', 'Hughes'], ['Chloe', 'Bennett'],
      ['Daniel', 'Reyes'], ['Grace', 'Kim'], ['Oliver', 'Grant'], ['Maya', 'Singh'], ['Lucas', 'Meyer'],
      ['Hannah', 'Brooks'], ['Noah', 'Fischer'], ['Sofia', 'Rossi'], ['Leo', 'Carter'], ['Zoe', 'Walsh'],
    ],
    subjects: [
      'Confirm your email', 'Your sign-in code: {n}', 'Receipt for order #{n}', 'Reset your password',
      'Welcome to Lumen', 'Your December invoice', 'New sign-in detected', 'You were invited to a team',
      'Your weekly report', 'Payment failed for invoice #{n}',
    ],
    hello: (first) => `Hi ${first}, your Lumen account is ready. Just reply to this email if you have any questions.`,
    bounces: [['john', 'Your order shipped'], ['purchasing', 'Receipt for order #{n}'], ['billing', 'Your December invoice']],
    inboxes: [['Support', 'support'], ['Sales', 'sales']],
    labels: ['Bug', 'Feedback', 'Partnership', 'Urgent', 'Billing'],
    threads: [
      [0, 'App freezes at sign-in (Android 15)', 3, true, 'Bug', ['Since yesterday’s update the app closes right after sign-in. Android 15, Pixel 8. Already reinstalled.']],
      [1, 'September invoice never arrived', 37, true, 'Billing', ['Hi, our September invoice never reached accounting. Could you resend it to this address?']],
      [2, 'Re: Confirm your email', 201, true, '', ['The confirmation link expired before I opened it. Could you send another one?']],
      [3, 'Question about the annual plan', 389, true, '', ['Does the annual plan have the same limits as the monthly one? We are 12 people.']],
      [4, 'Thanks, all sorted', 1520, false, '', ['Access is working again, thank you.', 'Glad to hear. If it happens again, reply here.', 'Will do, thanks.']],
      [5, 'Partnership proposal', 2900, false, 'Partnership', ['We run an agency and would like to recommend Lumen to our clients. Can we talk?', 'Sure. Does Thursday at 3 pm work?']],
      [6, 'Idea: CSV export', 4300, false, 'Feedback', ['Exporting reports as CSV would be great.']],
      [7, 'Charged twice', 5800, false, 'Billing', ['I was charged twice in November.', 'We refunded the second charge. It should show on your statement within 5 days.']],
      [8, 'Webhook integration failing', 8600, false, 'Bug', ['The webhook has returned 401 since Monday.', 'The secret was rotated on Monday. Update it on your server and let me know.']],
      [9, 'Re: order #4821', 11500, false, '', ['It arrived, thanks.']],
    ],
    received: ['Re: Receipt for your order', 'Question about my invoice', 'Out of office until Monday', 'Fwd: contract'],
    apiKeys: ['Production', 'prod-vercel', 'staging', 'ci-github', 'queue-worker', 'preview'],
    rename: {
      segments: ['All customers', 'Active customers', 'Free trial', 'Newsletter', 'Inactive for 90 days', 'Annual plan'],
      topics: ['Product news', 'Offers', 'Changelog', 'Events', 'Tips', 'Surveys', 'Security', 'Partners'],
      templates: ['Welcome', 'Receipt', 'Reset password', 'Invite', 'Invoice', 'Sign-in alert'],
      broadcasts: ['December product news', 'Changelog 2.4', 'Invite: January webinar', 'Quick survey', 'Year in review'],
      automations: ['Onboarding', 'Trial ending', 'Win-back', 'Post-purchase', 'Abandoned cart'],
    },
  },
};

const HOSTS = ['example.com', 'example.org', 'example.net'];
const LABEL_COLORS = ['red', 'orange', 'yellow', 'green', 'blue'];

export function buildDemoTeam({ lang, seed, now = Date.now() }) {
  const c = COPY[lang];
  const r = rng(seed);
  const brand = BRAND;
  const t = buildTeam({ id: `team_demo_${lang}`, name: c.name, scale: 0.05, seed, now, brand });
  // The domain still verifying: SPF found, DKIM pending, sending only.
  Object.assign(t.domains[1], { _verified: ['SPF'], capabilities: { sending: 'enabled', receiving: 'disabled' } });
  // About 12 thousand sent a day, like the board.
  t.metricsBase = 720;
  t.metricsShape = { trend: 0.012, bounce: 0.006, failed: 0.0003, lastHourBounced: c.bounces.length };
  const body = (title, para) => htmlBody(title, para, brand, c.cta);
  const people = c.people.map(([first, last], i) => ({
    first, last, email: `${first}.${last}`.normalize('NFD').replace(/[^\w.]/g, '').toLowerCase() + `@${HOSTS[i % HOSTS.length]}`,
  }));
  const subject = (s) => s.replace('{n}', String(r.int(10000, 99999)));
  const tags = [[{ name: 'category', value: 'transactional' }], [{ name: 'env', value: 'prod' }], []];

  // ---- Sent emails: 3 bounces in the last hour at one customer, 2 scheduled, the rest delivered or engaged.
  const email = ({ to, subj, ev, at, first, sendAt = null }) => ({
    id: r.uuid(), to: [to], from: `${brand.name} <no-reply@${brand.domain}>`, created_at: fmt(at), subject: subj,
    cc: null, bcc: null, reply_to: null, last_event: ev, scheduled_at: sendAt && fmt(sendAt),
    html: body(subj, c.hello(first)), text: c.hello(first), tags: r.pick(tags), attachments: [], _t: at,
  });
  const emails = c.bounces.map(([local, s], i) =>
    email({ to: `${local}@${BOUNCE_DOMAIN}`, subj: subject(s), ev: 'bounced', at: now - (8 + i * 14) * MIN, first: local }),
  );
  for (let i = 0; i < 2; i++) {
    const p = people[(i * 4 + 2) % people.length];
    emails.push(email({ to: p.email, subj: subject(c.subjects[5]), ev: 'scheduled', at: now - (30 + i * 90) * MIN, sendAt: now + (3 + i * 20) * HOUR, first: p.first }));
  }
  let at = now - MIN;
  for (let i = 0; i < 160; i++) {
    const p = people[i % people.length];
    const ev = i % 23 === 7 ? 'delivery_delayed' : i % 5 === 0 ? 'clicked' : i % 3 === 0 ? 'opened' : 'delivered';
    emails.push(email({ to: p.email, subj: subject(c.subjects[i % c.subjects.length]), ev, at, first: p.first }));
    at -= r.int(2, 9 + i) * MIN;
  }
  t.emails = emails.sort((a, b) => b._t - a._t);

  // ---- Received emails on the receiving domain.
  t.received = t.received.slice(0, 20).map((e, i) => {
    const p = people[(i + 3) % people.length];
    const subj = c.received[i % c.received.length];
    return { ...e, from: `${p.first} ${p.last} <${p.email}>`, subject: subj, message_id: `<${r.uuid()}@${p.email.split('@')[1]}>`, html: body(subj, c.hello(p.first)), text: c.hello(p.first) };
  });

  // ---- Names of the generated lists, in the team's language.
  const rename = (list, names, key = 'name') => list.forEach((x, i) => (x[key] = names[i % names.length]));
  rename(t.segments, c.rename.segments);
  rename(t.topics, c.rename.topics);
  t.templates.forEach((x, i) => (x.name = c.rename.templates[i % c.rename.templates.length]));
  t.automations.forEach((x, i) => (x.name = c.rename.automations[i % c.rename.automations.length]));
  t.broadcasts.forEach((x, i) => {
    const s = c.rename.broadcasts[i % c.rename.broadcasts.length];
    Object.assign(x, { name: s, subject: s, html: body(s, c.hello(people[i % people.length].first)), text: c.hello(people[i % people.length].first) });
  });
  // One broadcast in progress, for the widget and Live Activity.
  if (t.broadcasts[0]) Object.assign(t.broadcasts[0], { status: 'sending', sent_at: null, created_at: fmt(now - 20 * MIN), _t: now - 20 * MIN });

  // ---- API keys: the one the screenshot revokes was used 4 minutes ago.
  t.apiKeys = c.apiKeys.map((name, i) => ({
    id: r.uuid(), name, created_at: fmt(now - (300 - i * 40) * DAY),
    last_used_at: i === 1 ? fmt(now - 4 * MIN) : i === 5 ? null : fmt(now - r.int(1, 60 * 24 * 6) * MIN),
  }));

  // ---- Inboxes.
  t.inboxes = c.inboxes.map(([name, local], k) => {
    const address = `${local}@${brand.domain}`;
    const labels = c.labels.map((ln, i) => ({ id: r.uuid(), name: ln, color: LABEL_COLORS[i], created_at: iso(now - 90 * DAY) }));
    const source = k === 0 ? c.threads : c.threads.slice(5, 8);
    const threads = source.map(([who, subj, ago, unread, label, messages]) => {
      const p = people[who];
      const start = now - ago * MIN - (messages.length - 1) * 40 * MIN;
      const msgs = messages.map((text, j) => {
        const inbound = j % 2 === 0;
        const s = j === 0 ? subj : `Re: ${subj.replace(/^Re: /, '')}`;
        return {
          id: r.uuid(), direction: inbound ? 'inbound' : 'outbound', from: inbound ? `${p.first} ${p.last} <${p.email}>` : `${brand.name} <${address}>`,
          to: inbound ? [address] : [p.email], cc: [], reply_to: [], subject: s, html: `<p>${text}</p>`, text, attachments: [],
          read: true, received_at: iso(start + j * 40 * MIN),
        };
      });
      if (unread) msgs[msgs.length - 1].read = false;
      const tagged = labels.filter((l) => l.name === label).map(({ id, name: ln, color }) => ({ id, name: ln, color }));
      const last = start + (messages.length - 1) * 40 * MIN;
      return {
        id: r.uuid(), subject: subj, from: `${p.first} ${p.last} <${p.email}>`, to: [address], cc: [], labels: tagged,
        email_count: msgs.length, has_attachment: false, has_draft: false, read: !unread, received_at: iso(last),
        folder: 'inbox', emails: msgs, _t: last,
      };
    }).sort((a, b) => b._t - a._t);
    return {
      id: r.uuid(), name, email_address: address, from_name: brand.name, created_at: iso(now - 120 * DAY),
      domain_id: t.domains[0].id, receiving_address: null, labels, threads, drafts: [],
      agent: { object: 'inbox_agent', instructions: null, tone: null, actions: [] },
    };
  });

  return t;
}

export const buildDemoTeams = (seed) => [buildDemoTeam({ lang: 'pt', seed: seed + 10 }), buildDemoTeam({ lang: 'en', seed: seed + 10 })];
