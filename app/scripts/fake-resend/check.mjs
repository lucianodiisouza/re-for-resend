#!/usr/bin/env node
// Sanity check of the fake Resend: signs in like the app, walks the routes app/src/api uses and checks
// pagination, the rate limit and the refresh-token rules. Run with the server up:
//   node scripts/fake-resend/check.mjs [http://localhost:8790]

import { Buffer } from 'node:buffer';
import { createHash, randomBytes } from 'node:crypto';

const BASE = process.argv[2] ?? 'http://localhost:8790';
const UA = { 'User-Agent': 'fake-resend-check' };
let failures = 0;
const ok = (cond, label) => {
  if (!cond) failures++;
  console.log(`${cond ? '  ok ' : '  FALHOU'}  ${label}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function signIn(team) {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const redirect = 're://oauth/callback';
  const page = await (await fetch(`${BASE}/oauth/authorize?${new URLSearchParams({ client_id: 'x', response_type: 'code', redirect_uri: redirect, state: 's1', code_challenge: challenge, code_challenge_method: 'S256' })}`)).text();
  const links = [...page.matchAll(/href="(re:\/\/oauth\/callback\?[^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
  const order = ['team_volume', 'team_small', 'team_empty', 'team_send'];
  const code = new URL(links[order.indexOf(team)]).searchParams.get('code');
  const res = await fetch(`${BASE}/oauth/token`, {
    method: 'POST',
    headers: { ...UA, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirect, client_id: 'x' }),
  });
  return res.json();
}

function client(token) {
  return async (path, init = {}) => {
    for (;;) {
      const res = await fetch(BASE + path, {
        method: init.method ?? 'GET',
        headers: { ...UA, Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
        body: init.body ? JSON.stringify(init.body) : undefined,
      });
      if (res.status === 429 && !init.no429) {
        await sleep(Number(res.headers.get('retry-after') ?? 1) * 1000);
        continue;
      }
      return { status: res.status, headers: res.headers, json: await res.json().catch(() => null) };
    }
  };
}

async function walk(api, path) {
  let after;
  let pages = 0;
  const ids = new Set();
  for (;;) {
    const r = await api(`${path}${path.includes('?') ? '&' : '?'}limit=100${after ? `&after=${after}` : ''}`);
    pages++;
    for (const x of r.json.data) ids.add(x.id);
    if (!r.json.has_more) return { pages, count: ids.size };
    after = r.json.data.at(-1).id;
  }
}

console.log(`Resend falsa em ${BASE}\n`);
await fetch(`${BASE}/__reset`);

console.log('Login');
const tok = await signIn('team_volume');
ok(tok.access_token && tok.refresh_token && tok.expires_in === 900, 'troca de código devolve tokens');
const claims = JSON.parse(Buffer.from(tok.access_token.split('.')[1], 'base64url').toString());
ok(claims.team_id === 'team_volume', 'JWT traz team_id');
const api = client(tok.access_token);

console.log('Paginação');
const contacts = await walk(api, '/contacts');
ok(contacts.count === 5000 && contacts.pages === 50, `contatos: ${contacts.count} em ${contacts.pages} páginas`);
const sup = await walk(api, '/suppressions');
ok(sup.count === 500, `suppressions: ${sup.count}`);
const emails = await walk(api, '/emails');
ok(emails.count === 2000, `emails: ${emails.count}`);
const domains = await api('/domains');
ok(domains.json.data.length === 32 && !domains.json.has_more, 'domínios sem limit voltam todos');
const def = await api('/emails');
ok(def.json.data.length === 20 && def.json.has_more, 'limit padrão 20');
ok((await api('/emails?limit=500')).status === 422, 'limit acima de 100 é 422');
ok((await api('/emails?after=nao-existe')).status === 422, 'cursor inválido é 422');

console.log('Rotas que o app usa');
const email = (await api('/emails?limit=1')).json.data[0];
const inbox = (await api('/inboxes')).json.data[0];
const thread = (await api(`/inboxes/${inbox.id}/threads?limit=1`)).json.data[0];
const wh = (await api('/webhooks')).json.data[0];
const whEvent = (await api(`/webhooks/${wh.id}/events?limit=1`)).json.data[0];
const auto = (await api('/automations?limit=100')).json.data.find(Boolean);
const run = (await api(`/automations/${auto.id}/runs?limit=1`)).json.data[0];
const broadcast = (await api('/broadcasts?limit=100')).json.data.find((b) => b.status === 'sent');
const contact = (await api('/contacts?limit=1')).json.data[0];
const received = (await api('/emails/receiving?limit=1')).json.data[0];
const template = (await api('/templates?limit=1')).json.data[0];
const event = (await api('/events?limit=1')).json.data[0];
const gets = [
  '/usage', '/api-keys', '/webhooks', `/webhooks/${wh.id}`, `/webhooks/${wh.id}/events/${whEvent.id}`, `/webhooks/${wh.id}/events/${whEvent.id}/attempts`,
  `/emails/${email.id}`, `/emails/${email.id}/attachments`, `/emails/receiving/${received.id}`, `/emails/receiving/${received.id}/attachments`,
  '/logs?limit=5', `/broadcasts/${broadcast.id}`, `/broadcasts/${broadcast.id}/recipients?type=opened&limit=10`, `/broadcasts/${broadcast.id}/clicked-links`,
  `/templates/${template.id}`, `/contacts/${contact.id}`, `/contacts/${encodeURIComponent(contact.email)}`, `/contacts/${contact.id}/segments`, `/contacts/${contact.id}/topics?limit=100`,
  '/contact-properties?limit=100', '/contacts/imports?limit=20', '/segments', '/segments/metrics?metrics=all_contacts&dimensions=segment', '/topics?limit=100',
  `/automations/${auto.id}`, ...(run ? [`/automations/${auto.id}/runs/${run.id}`] : []), '/events?limit=20', `/events/${encodeURIComponent(event.name)}`, '/oauth/grants?limit=100',
  `/inboxes/${inbox.id}`, `/inboxes/${inbox.id}/threads/${thread.id}`, `/inboxes/${inbox.id}/threads/${thread.id}/emails?limit=100`,
  `/inboxes/${inbox.id}/threads/search?query=login`, `/inboxes/${inbox.id}/labels`, `/inboxes/${inbox.id}/drafts?limit=100`, `/inboxes/${inbox.id}/agent`,
  `/domains/${domains.json.data[0].id}`,
  `/emails/metrics?start_date=${new Date(Date.now() - 2 * 86_400_000).toISOString()}&granularity=hourly&metrics=sent,delivered,bounced&dimensions=period&timezone=America/Sao_Paulo`,
  '/emails/metrics?start_date=2026-11-01&granularity=daily&metrics=sent,bounced&dimensions=domain&timezone=America/Sao_Paulo',
];
for (const g of gets) {
  const r = await api(g);
  ok(r.status === 200, `GET ${g.split('?')[0]}`);
}
const m = await api(`/emails/metrics?start_date=${new Date(Date.now() - 2 * 86_400_000).toISOString()}&granularity=hourly&metrics=sent&dimensions=period&timezone=America/Sao_Paulo`);
ok(m.json.data.length >= 48 && m.json.totals.sent > 0, `métricas por hora: ${m.json.data.length} baldes, ${m.json.totals.sent} enviados`);

console.log('Escritas');
const sent = await api('/emails', { method: 'POST', body: { from: 'a@acme.example', to: ['b@example.com'], subject: 'oi', text: 'oi' }, headers: { 'Idempotency-Key': 'k1' } });
const again = await api('/emails', { method: 'POST', body: { from: 'a@acme.example', to: ['b@example.com'], subject: 'oi', text: 'oi' }, headers: { 'Idempotency-Key': 'k1' } });
ok(sent.json.id && again.json.id === sent.json.id, 'Idempotency-Key repete a mesma resposta');
const conflict = await api('/emails', { method: 'POST', body: { from: 'a@acme.example', to: ['c@example.com'], subject: 'oi', text: 'oi' }, headers: { 'Idempotency-Key': 'k1' } });
ok(conflict.status === 409, 'mesma chave com outro corpo é 409');
const batch = await api('/emails/batch', { method: 'POST', body: [{ from: 'a@acme.example', to: ['b@example.com'], subject: 'x', text: 'x' }, { from: 'a@acme.example', subject: 'sem to' }], headers: { 'x-batch-validation': 'permissive' } });
ok(batch.json.data.length === 1 && batch.json.errors.length === 1, 'batch permissivo lista o erro');
const supp = await api('/suppressions/batch/add', { method: 'POST', body: { emails: ['z1@example.com', 'z2@example.com'] } });
ok(supp.json.data.length === 2, 'suppression em lote');
ok((await api('/suppressions/z1%40example.com')).status === 200, 'suppression por email');
const patched = await api(`/contacts/${contact.id}`, { method: 'PATCH', body: { first_name: 'Teste', properties: { plan: 'pro' } } });
ok(patched.status === 200, 'editar contato');
const labeled = await api(`/inboxes/${inbox.id}/threads/${thread.id}/labels`, { method: 'PUT', body: { labels: [] } });
ok(labeled.status === 200 && labeled.json.data.length === 0, 'set thread labels');

console.log('Limite de requisições');
const burst = await Promise.all(Array.from({ length: 25 }, () => api('/domains', { no429: true })));
const limited = burst.filter((r) => r.status === 429);
ok(limited.length >= 10 && limited[0].headers.get('retry-after'), `rajada de 25: ${limited.length}× 429 com retry-after`);
await sleep(1100);
const r1 = await api('/domains');
ok(r1.headers.get('ratelimit-limit') === '10' && r1.headers.get('ratelimit-remaining') !== null, 'headers ratelimit-*');

console.log('Refresh token');
const refresh = (rt) => fetch(`${BASE}/oauth/token`, { method: 'POST', headers: { ...UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: rt, client_id: 'x' }) });
const t2 = await (await refresh(tok.refresh_token)).json();
ok(t2.refresh_token && t2.refresh_token !== tok.refresh_token, 'refresh rotaciona');
const reuse = await refresh(tok.refresh_token);
ok(reuse.status === 400 && (await reuse.json()).error === 'invalid_grant', 'reusar o antigo é invalid_grant');
ok((await refresh(t2.refresh_token)).status === 400, 'e revoga o grant inteiro');
ok((await client(t2.access_token)('/domains')).status === 401, 'access token do grant revogado é 401');

console.log('Outros times');
const empty = client((await signIn('team_empty')).access_token);
const e1 = await empty('/emails');
ok(e1.json.data.length === 0 && !e1.json.has_more, 'time vazio sem emails');
const sendOnly = client((await signIn('team_send')).access_token);
ok((await sendOnly('/domains')).status === 401, 'só envio: 401 em leitura');
ok((await sendOnly('/emails', { method: 'POST', body: { from: 'a@acme.example', to: ['b@example.com'], subject: 'x', text: 'x' } })).status === 200, 'só envio: pode enviar');

await fetch(`${BASE}/__mark?label=check`, { method: 'POST' });
console.log(failures ? `\n${failures} falha(s)` : '\nTudo certo');
process.exit(failures ? 1 : 0);
