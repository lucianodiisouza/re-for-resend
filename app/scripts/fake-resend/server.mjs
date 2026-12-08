#!/usr/bin/env node
// Fake Resend API for testing the app with an account far bigger than any real one we have.
// No dependencies: node scripts/fake-resend/server.mjs (or npm run fake-resend). See README.md here.
//
// - Same paths and shapes as api.resend.com for everything app/src/api calls, cursor pagination included.
// - Six teams on the sign-in page: Volume (5k contacts, 2k emails…), Pequeno, Vazio, Só envio, and the two
//   demo teams for store screenshots (demo.mjs).
// - OAuth 2.1 + PKCE like Resend's: 15-min JWT with team_id, refresh tokens that rotate, and reusing an
//   old refresh token revokes the whole grant (the bug the app's serialized refresh guards against).
// - Rate limit of 10 req/s per team with ratelimit-* headers and real 429s, plus latency.
// - Request counter: every request is logged, and POST /__mark?label=… prints what happened since the
//   last mark, grouped by route. That is how the request budget in PLANO-1.0.md is checked.

import { Buffer } from 'node:buffer';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';

import { buildTeams, DAY, fmt, HOUR, iso, rng } from './data.mjs';
import { buildDemoTeams } from './demo.mjs';

const env = (k, d) => (process.env[k] === undefined || process.env[k] === '' ? d : process.env[k]);
const PORT = Number(env('PORT', 8790));
const SCALE = Number(env('FAKE_SCALE', 1));
const SEED = Number(env('FAKE_SEED', 42));
const LATENCY = Number(env('FAKE_LATENCY_MS', 120));
const RATE = Number(env('FAKE_RATE', 10));
const TOKEN_TTL = Number(env('FAKE_TOKEN_TTL', 900));
const QUIET = env('FAKE_QUIET', '') === '1';

let teams = new Map();
const build = () => {
  const t0 = Date.now();
  teams = new Map([...buildTeams(SCALE, SEED), ...buildDemoTeams(SEED)].map((t) => [t.id, t]));
  return Date.now() - t0;
};
const buildMs = build();
const rand = rng(SEED + 999);

// ---------------------------------------------------------------- helpers

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Date.now();
const newId = () => rand.uuid();
const b64url = (s) => Buffer.from(s).toString('base64url');

class HttpError extends Error {
  constructor(status, name, message) {
    super(message);
    this.status = status;
    this.name = name;
  }
}
const notFound = (what = 'Resource') => new HttpError(404, 'not_found', `${what} not found`);
const invalid = (message) => new HttpError(422, 'validation_error', message);

// Drops internal fields (`_t`, nested collections) before anything leaves the server.
function clean(o, omit = []) {
  const out = {};
  for (const [k, v] of Object.entries(o)) if (!k.startsWith('_') && !omit.includes(k)) out[k] = v;
  return out;
}

// Cursor pagination as Resend does it: `limit` 1–100, `after`/`before` an item id. Some lists return
// everything when no limit is given (domains, api keys, segments); the rest default to 20.
function page(items, q, { allIfNoLimit = false } = {}) {
  let limit = q.limit === undefined ? (allIfNoLimit ? Infinity : 20) : Number(q.limit);
  if (!Number.isFinite(limit) && limit !== Infinity) throw invalid('`limit` must be a number');
  if (limit !== Infinity && (limit < 1 || limit > 100)) throw invalid('`limit` must be between 1 and 100');
  if (q.after && q.before) throw invalid('Use either `after` or `before`, not both');
  let start = 0;
  let end = items.length;
  if (q.after) {
    const i = items.findIndex((x) => x.id === q.after);
    if (i < 0) throw invalid('Invalid `after` cursor');
    start = i + 1;
  }
  if (q.before) {
    const i = items.findIndex((x) => x.id === q.before);
    if (i < 0) throw invalid('Invalid `before` cursor');
    end = i;
    start = limit === Infinity ? 0 : Math.max(0, end - limit);
  }
  const slice = items.slice(start, limit === Infinity ? end : Math.min(end, start + limit));
  const has_more = q.before ? start > 0 : start + slice.length < end;
  return { object: 'list', has_more, data: slice };
}

const list = (items, q, project = (x) => clean(x), opts) => {
  const p = page(items, q, opts);
  return { ...p, data: p.data.map(project) };
};

const find = (items, id, what) => {
  const x = items.find((i) => i.id === id);
  if (!x) throw notFound(what);
  return x;
};
const remove = (items, id, what) => {
  const i = items.findIndex((x) => x.id === id);
  if (i < 0) throw notFound(what);
  return items.splice(i, 1)[0];
};
const deleted = (object, id) => ({ object, id, deleted: true });
const csv = (v) => (v === undefined ? undefined : String(v).split(',').filter(Boolean));

// Lazy state changes, so things "happen" without timers: sent email gets delivered, a domain verifies.
function settle(t) {
  const n = now();
  for (const e of t.emails) if (e._settleAt && e._settleAt <= n) { e.last_event = e._settleTo; delete e._settleAt; }
  for (const d of t.domains) if (d._verifyAt && d._verifyAt <= n) { d.status = d._verifyTo; delete d._verifyAt; }
  for (const b of t.broadcasts) if (b._sentAt && b._sentAt <= n) { b.status = 'sent'; b.sent_at = fmt(n); delete b._sentAt; }
  for (const imp of t.imports) if (imp._doneAt && imp._doneAt <= n) {
    imp.status = 'completed'; imp.completed_at = fmt(n); imp.counts = { total: 120, created: 100, updated: 15, skipped: 4, failed: 1 }; delete imp._doneAt;
  }
}

// ---------------------------------------------------------------- metrics

// Deterministic per-hour volume: a daily curve plus noise, so the chart and the deltas look real and
// stay the same between runs.
function noise(seed, i) {
  let x = (seed * 374761393 + i * 668265263) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
function hourMetrics(t, hourStart) {
  if (!t.metricsBase) return null;
  const idx = Math.floor(hourStart / HOUR);
  const h = new Date(hourStart).getUTCHours();
  const curve = 0.35 + 0.65 * Math.max(0, Math.sin(((h - 9) / 24) * 2 * Math.PI) * 0.5 + 0.5);
  // A team can shape its numbers (the demo teams: steady growth, a healthy bounce rate, a set count of
  // bounces in the last hour).
  const shape = t.metricsShape;
  const daysAgo = Math.max(0, (now() - hourStart) / DAY);
  const growth = shape ? Math.max(0.3, 1 - shape.trend * daysAgo) : 1;
  const sent = Math.round(t.metricsBase * growth * curve * (0.7 + 0.6 * noise(t.seed, idx)));
  let bounced = Math.round(sent * (shape ? shape.bounce : 0.006 + 0.02 * noise(t.seed + 7, idx)));
  // The app asks for bounces since an hour ago, which spans the current and the previous hour.
  if (shape?.lastHourBounced != null && now() - hourStart < 2 * HOUR) bounced = hourStart > now() - HOUR ? shape.lastHourBounced : 0;
  const failed = Math.round(sent * (shape ? shape.failed : 0.002));
  const delivered = Math.max(0, sent - bounced - Math.round(sent * 0.004));
  return {
    sent, delivered, bounced,
    bounced_permanent: Math.round(bounced * 0.7), bounced_transient: bounced - Math.round(bounced * 0.7),
    delivery_delayed: Math.round(sent * 0.003), failed, suppressed: Math.round(sent * (shape ? 0.001 : 0.004)),
    complained: Math.round(sent * 0.0006 * noise(t.seed + 3, idx) * 2), unique_opened: Math.round(delivered * (0.3 + 0.1 * noise(t.seed + 5, idx))),
    unique_clicked: Math.round(delivered * (0.04 + 0.04 * noise(t.seed + 9, idx))),
  };
}

// Offset of a timezone from UTC at a given instant, in ms.
function tzOffset(tz, at) {
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(at).map((p) => [p.type, p.value]));
    return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second) - Math.floor(at / 1000) * 1000;
  } catch {
    return 0;
  }
}
const pad = (n) => String(n).padStart(2, '0');
function localStr(at, tz, withHour) {
  const d = new Date(at + tzOffset(tz, at));
  const day = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  return withHour ? `${day} ${pad(d.getUTCHours())}:00:00` : day;
}

function metrics(t, q) {
  if (!q.start_date) throw invalid('`start_date` is required');
  const tz = q.timezone || 'UTC';
  const granularity = q.granularity || 'daily';
  const names = csv(q.metrics) ?? ['sent'];
  const dims = csv(q.dimensions) ?? [];
  // A bare date is midnight in the given timezone.
  const parseStart = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(`${s}T00:00:00Z`) - tzOffset(tz, Date.parse(`${s}T12:00:00Z`)) : Date.parse(s));
  const start = parseStart(q.start_date);
  const end = q.end_date ? parseStart(q.end_date) + (/^\d{4}-\d{2}-\d{2}$/.test(q.end_date) ? DAY : 0) : now();
  if (!Number.isFinite(start) || !Number.isFinite(end)) throw invalid('Invalid date');
  const pick = (m) => Object.fromEntries(names.map((k) => [k, m?.[k] ?? 0]));
  const add = (a, b) => { for (const k of names) a[k] = (a[k] ?? 0) + (b[k] ?? 0); };

  const totals = pick(null);
  const buckets = new Map();
  for (let h = Math.floor(start / HOUR) * HOUR; h < end; h += HOUR) {
    const m = hourMetrics(t, h);
    if (!m) continue;
    const row = pick(m);
    add(totals, row);
    const key = granularity === 'hourly' ? localStr(h, tz, true) : localStr(h, tz, false);
    if (!buckets.has(key)) buckets.set(key, pick(null));
    add(buckets.get(key), row);
  }
  const res = { object: 'metrics', start_date: new Date(start).toISOString(), end_date: new Date(end).toISOString(), granularity, totals };
  if (dims.includes('domain')) {
    const verified = t.domains.filter((d) => d.status === 'verified');
    res.data = verified.map((d, i) => {
      const share = (verified.length - i) / ((verified.length * (verified.length + 1)) / 2);
      return { domain_id: d.id, domain_name: d.name, ...Object.fromEntries(names.map((k) => [k, Math.round(totals[k] * share)])) };
    });
  } else if (dims.includes('period')) {
    res.data = [...buckets].map(([period, row]) => ({ period, ...row }));
  }
  return res;
}

// ---------------------------------------------------------------- domain records

function records(d) {
  const st = d.status === 'verified' ? 'verified' : d.status === 'failed' ? 'failed' : d.status === 'not_started' ? 'not_started' : 'pending';
  // _verified (demo teams): record kinds already found, the rest still pending.
  const ok = (kind) => (d._verified?.includes(kind) ? 'verified' : null);
  const recs = [
    { record: 'SPF', name: d.custom_return_path ?? 'send', type: 'MX', ttl: 'Auto', status: ok('SPF') ?? st, value: 'feedback-smtp.us-east-1.amazonses.com', priority: 10 },
    { record: 'SPF', name: d.custom_return_path ?? 'send', type: 'TXT', ttl: 'Auto', status: ok('SPF') ?? (d.status === 'partially_verified' ? 'verified' : st), value: '"v=spf1 include:amazonses.com ~all"' },
    { record: 'DKIM', name: 'resend._domainkey', type: 'TXT', ttl: 'Auto', status: st, value: `p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQ${d.id.replace(/-/g, '')}IDAQAB` },
  ];
  if (d.tracking_subdomain) recs.push({ record: 'Tracking', name: d.tracking_subdomain, type: 'CNAME', ttl: 'Auto', status: st, value: 'links.resend.com' });
  if (d.capabilities?.receiving === 'enabled') recs.push({ record: 'Receiving', name: '@', type: 'MX', ttl: 'Auto', status: st, value: 'inbound-smtp.us-east-1.amazonaws.com', priority: 10 });
  if (d._forge) recs.push({ record: 'SPF', name: d._forge, type: 'CNAME', ttl: 'Auto', status: d._forgeVerified ? 'verified' : 'pending', value: 'forge.resend.com' });
  return recs;
}
const domainDetail = (d) => ({ object: 'domain', ...clean(d, ['_forge', '_forgeVerified', '_verified']), records: records(d) });
const domainSummary = (d) => clean(d, ['tracking_subdomain', 'tls', 'capabilities', 'claim', '_verified']);

// ---------------------------------------------------------------- auth

const codes = new Map(); // code -> { team, challenge, redirect }
const grants = new Map(); // grantId -> { team, scope, current refresh token, revoked }
// Teams whose access was revoked with /__revoke (as if from the Resend dashboard). Signing in again clears it.
const revokedTeams = new Set();

function jwt(team, grantId, scope) {
  const iat = Math.floor(now() / 1000);
  return [
    b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' })),
    b64url(JSON.stringify({ team_id: team, grant_id: grantId, scope, iat, exp: iat + TOKEN_TTL, iss: 'fake-resend' })),
    b64url('fake-signature'),
  ].join('.');
}
function issue(team, grantId, scope) {
  const rt = `rt_${team}_${grantId}_${randomBytes(9).toString('hex')}`;
  grants.set(grantId, { team, scope, rt, revoked: false });
  return { access_token: jwt(team, grantId, scope), token_type: 'Bearer', expires_in: TOKEN_TTL, refresh_token: rt, scope };
}

function authTeam(headers) {
  const h = headers.authorization ?? '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!token) throw new HttpError(401, 'missing_api_key', 'Missing API key in the authorization header');
  let claims;
  try {
    claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
  } catch {
    throw new HttpError(401, 'invalid_api_key', 'API key is invalid');
  }
  if (claims.exp * 1000 < now()) throw new HttpError(401, 'invalid_access_token', 'Access token expired');
  const g = grants.get(claims.grant_id);
  if (g?.revoked || revokedTeams.has(claims.team_id)) throw new HttpError(401, 'invalid_access_token', 'Grant revoked');
  const team = teams.get(claims.team_id);
  if (!team) throw new HttpError(401, 'invalid_api_key', 'Unknown team');
  return { team, scope: claims.scope };
}

function authorizePage(q) {
  const rows = [...teams.values()]
    .map((t) => {
      const code = randomBytes(12).toString('hex');
      codes.set(code, { team: t.id, challenge: q.code_challenge, redirect: q.redirect_uri, scope: t.scope });
      const href = `${q.redirect_uri}?${new URLSearchParams({ code, state: q.state ?? '' })}`;
      const size = `${t.contacts.length} contatos · ${t.emails.length} emails · ${t.domains.length} domínios`;
      return `<a class="team" href="${href}"><b>${t.name}</b><span>${size}${t.scope !== 'full_access' ? ' · escopo emails:send' : ''}</span></a>`;
    })
    .join('');
  const deny = `${q.redirect_uri}?${new URLSearchParams({ error: 'access_denied', state: q.state ?? '' })}`;
  return `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Resend falsa</title>
<style>body{font-family:system-ui;background:#0b0b0c;color:#f2f2f0;margin:0;padding:24px}h1{font-size:22px}p{color:#9a9aa2}
.team{display:block;background:#151517;border:1px solid #26262a;border-radius:14px;padding:16px;margin:12px 0;color:inherit;text-decoration:none}
.team span{display:block;color:#9a9aa2;font-size:13px;margin-top:4px}.deny{color:#fb923c}</style>
<h1>Resend falsa</h1><p>Escolha o time. Nada aqui é real: os dados são gerados e somem quando o servidor reinicia.</p>${rows}
<p><a class="deny" href="${deny}">Negar acesso</a></p>`;
}

function oauthToken(body) {
  const fail = (error, status = 400) => {
    throw Object.assign(new HttpError(status, error, error), { oauth: true });
  };
  if (body.grant_type === 'authorization_code') {
    const c = codes.get(body.code);
    if (!c) fail('invalid_grant');
    codes.delete(body.code);
    for (const [k, v] of codes) if (v.challenge === c.challenge) codes.delete(k);
    if (c.challenge) {
      const expected = createHash('sha256').update(body.code_verifier ?? '').digest('base64url');
      if (expected !== c.challenge) fail('invalid_grant');
    }
    revokedTeams.delete(c.team);
    return issue(c.team, randomBytes(6).toString('hex'), c.scope);
  }
  if (body.grant_type === 'refresh_token') {
    const m = /^rt_(.+)_([0-9a-f]{12})_[0-9a-f]+$/.exec(body.refresh_token ?? '');
    if (!m) fail('invalid_grant');
    const [, team, grantId] = m;
    if (revokedTeams.has(team)) fail('invalid_grant');
    const g = grants.get(grantId);
    if (g) {
      if (g.revoked) fail('invalid_grant');
      // Reusing a refresh token that was already rotated revokes the whole grant, like Resend.
      if (g.rt !== body.refresh_token) {
        g.revoked = true;
        log(`  !! refresh token reused: grant ${grantId} (${team}) revoked`);
        fail('invalid_grant');
      }
      return issue(g.team, grantId, g.scope);
    }
    // After a server restart grants are gone; accept the token so the app keeps its session.
    if (!teams.has(team)) fail('invalid_grant');
    return issue(team, grantId, teams.get(team).scope);
  }
  fail('unsupported_grant_type');
}

// ---------------------------------------------------------------- rate limit and counter

const windows = new Map(); // team -> timestamps in the last second
function rateLimit(team) {
  const n = now();
  const w = (windows.get(team) ?? []).filter((x) => n - x < 1000);
  windows.set(team, w);
  const reset = w.length ? Math.max(1, Math.ceil((1000 - (n - w[0])) / 1000)) : 1;
  if (w.length >= RATE) return { ok: false, headers: { 'ratelimit-limit': RATE, 'ratelimit-remaining': 0, 'ratelimit-reset': reset, 'retry-after': reset } };
  w.push(n);
  return { ok: true, headers: { 'ratelimit-limit': RATE, 'ratelimit-remaining': RATE - w.length, 'ratelimit-reset': reset } };
}

let seq = 0;
let sinceMark = [];
const totals = { requests: 0, limited: 0, unmocked: 0 };
const log = (s) => {
  if (!QUIET || s.startsWith('══') || s.includes('!!')) console.log(s);
};

function record(entry) {
  totals.requests++;
  if (entry.status === 429) totals.limited++;
  if (entry.route === 'UNMOCKED') totals.unmocked++;
  sinceMark.push(entry);
  const flag = entry.status === 429 ? '  ← 429' : entry.route === 'UNMOCKED' ? '  ← NÃO SIMULADO' : '';
  log(`${String(++seq).padStart(5)}  ${entry.method.padEnd(6)} ${entry.path.slice(0, 90).padEnd(60)} ${entry.status}  ${String(entry.ms).padStart(4)}ms  ${entry.team ?? ''}${flag}`);
}

function summary(label) {
  const by = new Map();
  for (const e of sinceMark) {
    const k = `${e.method} ${e.route}`;
    by.set(k, (by.get(k) ?? 0) + 1);
  }
  const first = sinceMark[0]?.at;
  const last = sinceMark.at(-1)?.at;
  const out = {
    label,
    requests: sinceMark.length,
    rate_limited: sinceMark.filter((e) => e.status === 429).length,
    unmocked: sinceMark.filter((e) => e.route === 'UNMOCKED').length,
    span_ms: first ? last - first : 0,
    by_route: Object.fromEntries([...by].sort((a, b) => b[1] - a[1])),
  };
  sinceMark = [];
  return out;
}

// ---------------------------------------------------------------- routes

const routes = [];
const on = (method, pattern, handler) => {
  const keys = [];
  const re = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)'))}$`);
  routes.push({ method, pattern, re, keys, handler });
};

// Emails -----------------------------------------------------------
const emailSummary = (e) => clean(e, ['html', 'text', 'tags', 'attachments']);
const sendOne = (t, body) => {
  if (!body?.from) throw invalid('Missing `from` field.');
  const to = [].concat(body.to ?? []);
  if (!to.length) throw invalid('Missing `to` field.');
  if (to.length > 50) throw invalid('Too many recipients: max 50.');
  if (!body.subject && !body.template) throw invalid('Missing `subject` field.');
  const n = now();
  const scheduled = body.scheduled_at ? Date.parse(body.scheduled_at) || n + HOUR : null;
  const e = {
    id: newId(), to, from: body.from, created_at: fmt(n), subject: body.subject ?? '(template)', cc: body.cc ?? null, bcc: body.bcc ?? null,
    reply_to: body.reply_to ? [].concat(body.reply_to) : null, last_event: scheduled ? 'scheduled' : 'queued',
    scheduled_at: scheduled ? fmt(scheduled) : null, html: body.html ?? null, text: body.text ?? null, tags: body.tags ?? [],
    attachments: (body.attachments ?? []).map((a) => ({ id: newId(), filename: a.filename, size: Math.round(((a.content?.length ?? 0) * 3) / 4), content_type: a.content_type ?? 'application/octet-stream', content_disposition: 'attachment' })),
    _t: n, ...(scheduled ? {} : { _settleAt: n + 5000, _settleTo: 'delivered' }),
  };
  t.emails.unshift(e);
  return e;
};
const idem = new Map(); // team:key -> { hash, result }
function idempotent(t, headers, body, fn) {
  const key = headers['idempotency-key'];
  if (!key) return fn();
  const k = `${t.id}:${key}`;
  const hash = createHash('sha1').update(JSON.stringify(body)).digest('hex');
  const prev = idem.get(k);
  if (prev) {
    if (prev.hash !== hash) throw new HttpError(409, 'invalid_idempotent_request', 'Same idempotency key used with a different request body.');
    return prev.result;
  }
  const result = fn();
  idem.set(k, { hash, result });
  return result;
}

on('GET', '/emails', ({ t, q }) => list(t.emails, q, emailSummary));
on('POST', '/emails', ({ t, body, headers }) => idempotent(t, headers, body, () => ({ id: sendOne(t, body).id })));
on('POST', '/emails/batch', ({ t, body, headers }) => {
  if (!Array.isArray(body)) throw invalid('Body must be an array.');
  if (body.length > 100) throw invalid('Max 100 emails per batch.');
  const permissive = headers['x-batch-validation'] === 'permissive';
  return idempotent(t, headers, body, () => {
    const data = [];
    const errors = [];
    body.forEach((b, index) => {
      try {
        if (b.attachments) throw invalid('Attachments are not supported in batch.');
        data.push({ id: sendOne(t, b).id });
      } catch (e) {
        if (!permissive) throw e;
        errors.push({ index, message: e.message });
      }
    });
    return permissive ? { data, errors } : { data };
  });
});
on('GET', '/emails/metrics', ({ t, q }) => metrics(t, q));
on('GET', '/emails/receiving', ({ t, q }) =>
  list(q.to ? t.received.filter((e) => e.to.includes(q.to)) : t.received, q, (e) => clean(e, ['html', 'text', 'headers', 'authentication'])));
on('GET', '/emails/receiving/:id', ({ t, p, base }) => {
  const e = find(t.received, p.id, 'Email');
  return { object: 'email', ...clean(e), received_for: e.to, raw: { download_url: `${base}/__files/${e.id}.eml`, expires_at: fmt(now() + HOUR) } };
});
on('GET', '/emails/receiving/:id/attachments', ({ t, p, q, base }) =>
  list(find(t.received, p.id, 'Email').attachments, q, (a) => ({ ...a, download_url: `${base}/__files/${encodeURIComponent(a.filename)}`, expires_at: fmt(now() + HOUR) })));
on('GET', '/emails/:id', ({ t, p }) => ({ object: 'email', ...clean(find(t.emails, p.id, 'Email'), ['attachments']) }));
on('PATCH', '/emails/:id', ({ t, p, body }) => {
  const e = find(t.emails, p.id, 'Email');
  if (e.last_event !== 'scheduled') throw invalid('Only scheduled emails can be updated.');
  e.scheduled_at = fmt(Date.parse(body.scheduled_at) || now() + HOUR);
  return { object: 'email', id: e.id };
});
on('POST', '/emails/:id/cancel', ({ t, p }) => {
  const e = find(t.emails, p.id, 'Email');
  if (e.last_event !== 'scheduled') throw invalid('Only scheduled emails can be canceled.');
  e.last_event = 'canceled';
  return { object: 'email', id: e.id };
});
on('POST', '/emails/:id/share', ({ t, p, base }) => {
  const e = find(t.emails, p.id, 'Email');
  return { id: e.id, url: `${base}/__share/${e.id}` };
});
on('GET', '/emails/:id/attachments', ({ t, p, q, base }) =>
  list(find(t.emails, p.id, 'Email').attachments, q, (a) => ({ ...a, download_url: `${base}/__files/${encodeURIComponent(a.filename)}`, expires_at: fmt(now() + HOUR) })));

// Domains ----------------------------------------------------------
on('GET', '/domains', ({ t, q }) => list(t.domains, q, domainSummary, { allIfNoLimit: true }));
on('POST', '/domains', ({ t, body }) => {
  if (!body?.name) throw invalid('Missing `name` field.');
  if (t.domains.some((d) => d.name === body.name)) throw new HttpError(403, 'validation_error', 'Domain already registered.');
  const d = { id: newId(), name: body.name, status: 'not_started', created_at: fmt(now()), region: body.region ?? 'us-east-1', custom_return_path: body.custom_return_path ?? 'send', open_tracking: false, click_tracking: false, tls: 'opportunistic', capabilities: { sending: 'enabled', receiving: 'disabled' } };
  t.domains.unshift(d);
  return domainDetail(d);
});
on('POST', '/domains/claim', ({ t, body }) => {
  if (!body?.name) throw invalid('Missing `name` field.');
  const d = { id: newId(), name: body.name, status: 'not_started', created_at: fmt(now()), region: body.region ?? 'us-east-1', open_tracking: false, click_tracking: false, capabilities: { sending: 'enabled', receiving: 'disabled' } };
  d.claim = { object: 'domain_claim', id: newId(), name: body.name, status: 'pending', domain_id: d.id, region: d.region, record: { type: 'TXT', name: `_resend-claim.${body.name}`, value: `resend-claim=${randomBytes(8).toString('hex')}`, ttl: 'Auto' }, blocked_reason: null, failure_reason: null, created_at: fmt(now()), expires_at: fmt(now() + 7 * DAY) };
  t.domains.unshift(d);
  return d.claim;
});
on('GET', '/domains/:id', ({ t, p }) => domainDetail(find(t.domains, p.id, 'Domain')));
on('PATCH', '/domains/:id', ({ t, p, body }) => {
  const d = find(t.domains, p.id, 'Domain');
  for (const k of ['open_tracking', 'click_tracking', 'tls', 'tracking_subdomain']) if (body[k] !== undefined) d[k] = body[k];
  if (body.capabilities) d.capabilities = { ...d.capabilities, ...body.capabilities };
  if (d.capabilities.sending === 'disabled' && d.capabilities.receiving === 'disabled') throw invalid('At least one capability must stay enabled.');
  return { object: 'domain', id: d.id };
});
on('DELETE', '/domains/:id', ({ t, p }) => deleted('domain', remove(t.domains, p.id, 'Domain').id));
on('POST', '/domains/:id/verify', ({ t, p, body }) => {
  const d = find(t.domains, p.id, 'Domain');
  if (body?.scope?.includes?.('forge')) {
    d._forgeVerified = true;
    return { object: 'domain', id: d.id };
  }
  // Names with "fail" never verify, so the failure states can be tested.
  d._verifyTo = /fail/.test(d.name) ? 'failed' : 'verified';
  d.status = 'pending';
  d._verifyAt = now() + 20_000;
  return { object: 'domain', id: d.id };
});
on('POST', '/domains/:id/forge', ({ t, p, body }) => {
  const d = find(t.domains, p.id, 'Domain');
  d._forge ??= body?.custom_return_path || `forge${rand.int(1, 99)}`;
  return domainDetail(d);
});
on('GET', '/domains/:id/claim', ({ t, p }) => {
  const d = find(t.domains, p.id, 'Domain');
  if (!d.claim) throw notFound('Domain claim');
  return d.claim;
});
on('POST', '/domains/:id/claim/verify', ({ t, p }) => {
  const d = find(t.domains, p.id, 'Domain');
  if (!d.claim) throw notFound('Domain claim');
  d.claim.status = 'completed';
  d.status = 'verified';
  return d.claim;
});

// Usage, API keys, OAuth grants --------------------------------------
on('GET', '/usage', ({ t }) => {
  const day = metrics(t, { start_date: new Date(now() - DAY).toISOString(), metrics: 'sent', granularity: 'hourly' }).totals.sent;
  const month = metrics(t, { start_date: new Date(now() - 30 * DAY).toISOString(), metrics: 'sent', granularity: 'daily' }).totals.sent;
  const tomorrow = new Date(); tomorrow.setUTCHours(24, 0, 0, 0);
  const nextMonth = new Date(); nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1, 1); nextMonth.setUTCHours(0, 0, 0, 0);
  return {
    object: 'usage',
    emails: { daily: { used: day, limit: null, sent: day, received: Math.round(day * 0.02), resets_at: tomorrow.toISOString() }, monthly: { used: month, limit: 500_000, sent: month, received: Math.round(month * 0.02), resets_at: nextMonth.toISOString() } },
    contacts: { used: t.contacts.length, limit: 10_000 }, segments: { used: t.segments.length, limit: null }, broadcasts: { used: t.broadcasts.length, limit: null },
    ai_credits: { used: 12, limit: 100, next_increase_at: null }, automation_runs: { used: t.automations.reduce((s, a) => s + a.runs.length, 0), limit: 50_000, resets_at: nextMonth.toISOString() },
    domains: { used: t.domains.length, limit: 1000 }, rate_limit: { limit: RATE, duration: '1s' },
  };
});
on('GET', '/api-keys', ({ t, q }) => list(t.apiKeys, q, undefined, { allIfNoLimit: true }));
on('POST', '/api-keys', ({ t, body }) => {
  if (!body?.name) throw invalid('Missing `name` field.');
  const k = { id: newId(), name: body.name, created_at: fmt(now()), last_used_at: null };
  t.apiKeys.unshift(k);
  return { id: k.id, token: `re_fake_${randomBytes(12).toString('hex')}` };
});
on('PATCH', '/api-keys/:id', ({ t, p, body }) => {
  const k = find(t.apiKeys, p.id, 'API key');
  if (body?.name) k.name = body.name;
  return { object: 'api_key', id: k.id };
});
on('DELETE', '/api-keys/:id', ({ t, p }) => deleted('api_key', remove(t.apiKeys, p.id, 'API key').id));
on('GET', '/oauth/grants', ({ t, q }) => list(t.grants, q));
on('DELETE', '/oauth/grants/:id', ({ t, p }) => {
  const g = find(t.grants, p.id, 'Grant');
  if (g.revoked_at) throw notFound('Grant');
  g.revoked_at = fmt(now());
  g.revoked_reason = 'revoked_by_user';
  return { object: 'oauth_grant', id: g.id, revoked_at: g.revoked_at, revoked_reason: g.revoked_reason };
});

// Webhooks ---------------------------------------------------------
on('GET', '/webhooks', ({ t, q }) => list(t.webhooks, q, (w) => clean(w, ['deliveries', 'signing_secret'])));
on('POST', '/webhooks', ({ t, body }) => {
  if (!body?.endpoint || !body?.events?.length) throw invalid('`endpoint` and `events` are required.');
  const w = { id: newId(), created_at: fmt(now()), status: 'enabled', endpoint: body.endpoint, events: body.events, signing_secret: `whsec_${randomBytes(16).toString('hex')}`, deliveries: [] };
  t.webhooks.unshift(w);
  return { object: 'webhook', id: w.id, signing_secret: w.signing_secret };
});
on('GET', '/webhooks/:id', ({ t, p }) => ({ object: 'webhook', ...clean(find(t.webhooks, p.id, 'Webhook'), ['deliveries']) }));
on('PATCH', '/webhooks/:id', ({ t, p, body }) => {
  const w = find(t.webhooks, p.id, 'Webhook');
  for (const k of ['status', 'events', 'endpoint']) if (body?.[k] !== undefined) w[k] = body[k];
  return { object: 'webhook', id: w.id };
});
on('DELETE', '/webhooks/:id', ({ t, p }) => deleted('webhook', remove(t.webhooks, p.id, 'Webhook').id));
on('POST', '/webhooks/:id/signing-secret/rotate', ({ t, p }) => {
  const w = find(t.webhooks, p.id, 'Webhook');
  w.signing_secret = `whsec_${randomBytes(16).toString('hex')}`;
  return { object: 'webhook', id: w.id, signing_secret: w.signing_secret };
});
on('GET', '/webhooks/:id/events', ({ t, p, q }) => list(find(t.webhooks, p.id, 'Webhook').deliveries, q, (e) => clean(e, ['payload', 'attempts', 'next_attempt_at'])));
on('GET', '/webhooks/:id/events/:eid', ({ t, p }) => ({ object: 'webhook_event', ...clean(find(find(t.webhooks, p.id, 'Webhook').deliveries, p.eid, 'Event'), ['attempts']) }));
on('GET', '/webhooks/:id/events/:eid/attempts', ({ t, p, q }) => list([...find(find(t.webhooks, p.id, 'Webhook').deliveries, p.eid, 'Event').attempts].reverse(), q));
on('POST', '/webhooks/:id/events/:eid/replay', ({ t, p }) => {
  const e = find(find(t.webhooks, p.id, 'Webhook').deliveries, p.eid, 'Event');
  e.attempts.push({ id: newId(), http_status_code: 200, response: '{"ok":true}', sent_at: fmt(now()) });
  e.status = 'success';
  e.next_attempt_at = null;
  return { object: 'webhook_event', id: e.id };
});

// Logs -------------------------------------------------------------
on('GET', '/logs', ({ t, q }) => list(t.logs, q, (l) => clean(l, ['request_body', 'response_body'])));
on('GET', '/logs/:id', ({ t, p }) => ({ object: 'log', ...clean(find(t.logs, p.id, 'Log')) }));

// Broadcasts -------------------------------------------------------
const bSummary = (b) => clean(b, ['from', 'subject', 'reply_to', 'preview_text', 'html', 'text', 'topic_id']);
const recipientsCache = new Map();
function recipients(t, b, type) {
  const k = `${b.id}:${type}`;
  if (!recipientsCache.has(k)) {
    if (b.status !== 'sent') return [];
    const rate = { delivered: 0.95, opened: 0.4, clicked: 0.08, bounced: 0.02, complained: 0.002, unsubscribed: 0.01 }[type] ?? 0;
    const pool = b.segment_id ? t.contacts.filter((c) => c.segments.includes(b.segment_id)) : t.contacts;
    const seed = [...b.id].reduce((s, c) => s + c.charCodeAt(0), 0);
    const out = pool.filter((c, i) => noise(seed + type.length, i) < rate).map((c, i) => ({
      id: c.id, contact_id: c.id, email: c.email, count: type === 'opened' || type === 'clicked' ? 1 + Math.floor(noise(seed, i) * 4) : undefined,
      clicked_links: type === 'clicked' ? [{ url: 'https://acme.example/app', clicks: 1 }] : undefined,
    }));
    recipientsCache.set(k, out);
  }
  return recipientsCache.get(k);
}
on('GET', '/broadcasts', ({ t, q }) => list(t.broadcasts, q, bSummary));
on('POST', '/broadcasts', ({ t, body }) => {
  if (!body?.segment_id || !body?.from || !body?.subject) throw invalid('`segment_id`, `from` and `subject` are required.');
  const n = now();
  const b = { id: newId(), name: body.name ?? null, segment_id: body.segment_id, status: 'draft', created_at: fmt(n), scheduled_at: null, sent_at: null, from: body.from, subject: body.subject, reply_to: body.reply_to ?? null, preview_text: null, html: body.html ?? null, text: body.text ?? null, topic_id: body.topic_id ?? null, _t: n };
  if (body.send) Object.assign(b, body.scheduled_at ? { status: 'scheduled', scheduled_at: fmt(Date.parse(body.scheduled_at) || n + HOUR) } : { status: 'sending', _sentAt: n + 15_000 });
  t.broadcasts.unshift(b);
  return { id: b.id };
});
on('GET', '/broadcasts/:id', ({ t, p }) => ({ object: 'broadcast', ...clean(find(t.broadcasts, p.id, 'Broadcast')) }));
on('PATCH', '/broadcasts/:id', ({ t, p, body }) => {
  const b = find(t.broadcasts, p.id, 'Broadcast');
  if (b.status !== 'draft') throw invalid('Only draft broadcasts can be updated.');
  for (const k of ['segment_id', 'from', 'subject', 'reply_to', 'html', 'text', 'name', 'topic_id']) if (body?.[k] !== undefined) b[k] = body[k];
  return { id: b.id };
});
on('DELETE', '/broadcasts/:id', ({ t, p }) => {
  const b = find(t.broadcasts, p.id, 'Broadcast');
  if (!['draft', 'scheduled'].includes(b.status)) throw invalid('Only draft or scheduled broadcasts can be deleted.');
  return deleted('broadcast', remove(t.broadcasts, p.id).id);
});
on('POST', '/broadcasts/:id/send', ({ t, p, body }) => {
  const b = find(t.broadcasts, p.id, 'Broadcast');
  if (b.status !== 'draft') throw invalid('Only draft broadcasts can be sent.');
  if (body?.scheduled_at) Object.assign(b, { status: 'scheduled', scheduled_at: fmt(Date.parse(body.scheduled_at) || now() + HOUR) });
  else Object.assign(b, { status: 'sending', _sentAt: now() + 15_000 });
  return { id: b.id };
});
on('POST', '/broadcasts/:id/cancel', ({ t, p }) => {
  const b = find(t.broadcasts, p.id, 'Broadcast');
  if (b.status !== 'scheduled') throw invalid('Only scheduled broadcasts can be canceled.');
  b.status = 'draft';
  b.scheduled_at = null;
  return { id: b.id };
});
on('POST', '/broadcasts/:id/duplicate', ({ t, p }) => {
  const b = find(t.broadcasts, p.id, 'Broadcast');
  const copy = { ...b, id: newId(), name: `${b.name ?? 'Broadcast'} (cópia)`, status: 'draft', created_at: fmt(now()), scheduled_at: null, sent_at: null, _t: now() };
  delete copy._sentAt;
  t.broadcasts.unshift(copy);
  return { id: copy.id };
});
on('GET', '/broadcasts/:id/recipients', ({ t, p, q }) => list(recipients(t, find(t.broadcasts, p.id, 'Broadcast'), q.type ?? 'delivered'), q, (r) => JSON.parse(JSON.stringify(r))));
on('GET', '/broadcasts/:id/clicked-links', ({ t, p, q }) => {
  const b = find(t.broadcasts, p.id, 'Broadcast');
  if (b.status !== 'sent') return { object: 'list', has_more: false, data: [] };
  const links = ['https://acme.example/app', 'https://acme.example/blog/novidades-de-dezembro', 'https://acme.example/precos', 'https://acme.example/docs/um-caminho-bem-longo/para/testar/truncamento?utm_source=resend&utm_medium=email'];
  return list(links.map((url, i) => ({ id: `${b.id.slice(0, 8)}-link-${i}`, url, clicks: 400 >> i, unique_clicks: 300 >> i })), q);
});

// Templates --------------------------------------------------------
const tplFind = (t, id) => t.templates.find((x) => x.id === id || x.alias === id) ?? (() => { throw notFound('Template'); })();
const tplSummary = (x) => clean(x, ['from', 'subject', 'html', 'text', 'variables', 'has_unpublished_versions', 'reply_to']);
const tplVars = (vars) => vars?.map((v) => ({ id: newId(), key: v.key, type: v.type, fallback_value: v.fallback_value ?? null }));
on('GET', '/templates', ({ t, q }) => list(t.templates, q, tplSummary));
on('POST', '/templates', ({ t, body }) => {
  if (!body?.name || !body?.html) throw invalid('`name` and `html` are required.');
  if (body.alias && t.templates.some((x) => x.alias === body.alias)) throw invalid('Alias already in use.');
  const n = now();
  const x = { id: newId(), name: body.name, alias: body.alias ?? null, status: 'draft', published_at: null, created_at: fmt(n), updated_at: fmt(n), from: body.from ?? null, subject: body.subject ?? null, html: body.html, text: body.text ?? null, reply_to: body.reply_to ?? null, variables: tplVars(body.variables) ?? [], has_unpublished_versions: false, _t: n };
  t.templates.unshift(x);
  return { id: x.id, object: 'template' };
});
on('GET', '/templates/:id', ({ t, p }) => ({ object: 'template', ...clean(tplFind(t, p.id)) }));
on('PATCH', '/templates/:id', ({ t, p, body }) => {
  const x = tplFind(t, p.id);
  for (const k of ['name', 'alias', 'from', 'subject', 'reply_to', 'html', 'text']) if (body?.[k] !== undefined) x[k] = body[k];
  if (body?.variables) x.variables = tplVars(body.variables);
  x.updated_at = fmt(now());
  if (x.status === 'published') x.has_unpublished_versions = true;
  return { id: x.id, object: 'template' };
});
on('DELETE', '/templates/:id', ({ t, p }) => deleted('template', remove(t.templates, tplFind(t, p.id).id).id));
on('POST', '/templates/:id/publish', ({ t, p }) => {
  const x = tplFind(t, p.id);
  Object.assign(x, { status: 'published', published_at: fmt(now()), has_unpublished_versions: false });
  return { id: x.id, object: 'template' };
});
on('POST', '/templates/:id/duplicate', ({ t, p }) => {
  const x = tplFind(t, p.id);
  const copy = { ...x, id: newId(), name: `${x.name} (cópia)`, alias: null, status: 'draft', published_at: null, created_at: fmt(now()), _t: now() };
  t.templates.unshift(copy);
  return { id: copy.id, object: 'template' };
});

// Contacts ---------------------------------------------------------
const contactFind = (t, idOrEmail) => t.contacts.find((c) => c.id === idOrEmail || c.email === idOrEmail) ?? (() => { throw notFound('Contact'); })();
const contactSummary = (c) => clean(c, ['properties', 'segments', 'topics']);
on('GET', '/contacts', ({ t, q }) => list(q.segment_id ? t.contacts.filter((c) => c.segments.includes(q.segment_id)) : t.contacts, q, contactSummary));
on('POST', '/contacts', ({ t, body }) => {
  if (!body?.email) throw invalid('Missing `email` field.');
  const existing = t.contacts.find((c) => c.email === body.email);
  if (existing) return { object: 'contact', id: existing.id };
  const n = now();
  const c = { id: newId(), email: body.email, first_name: body.first_name ?? null, last_name: body.last_name ?? null, created_at: fmt(n), unsubscribed: !!body.unsubscribed, properties: {}, segments: (body.segments ?? []).map((s) => s.id), topics: {}, _t: n };
  t.contacts.unshift(c);
  return { object: 'contact', id: c.id };
});
on('GET', '/contacts/imports', ({ t, q }) => list(q.status ? t.imports.filter((i) => i.status === q.status) : t.imports, q));
on('POST', '/contacts/imports', ({ t }) => {
  const n = now();
  const imp = { object: 'contact_import', id: newId(), status: 'in_progress', created_at: fmt(n), completed_at: null, counts: null, _t: n, _doneAt: n + 20_000 };
  t.imports.unshift(imp);
  return { object: 'contact_import', id: imp.id };
});
on('GET', '/contacts/imports/:id', ({ t, p }) => clean(find(t.imports, p.id, 'Import')));
on('GET', '/contacts/:id', ({ t, p }) => ({ object: 'contact', ...clean(contactFind(t, decodeURIComponent(p.id)), ['segments', 'topics']) }));
on('PATCH', '/contacts/:id', ({ t, p, body }) => {
  const c = contactFind(t, decodeURIComponent(p.id));
  for (const k of ['first_name', 'last_name', 'unsubscribed']) if (body?.[k] !== undefined) c[k] = body[k];
  for (const [k, v] of Object.entries(body?.properties ?? {})) {
    const def = t.properties.find((x) => x.key === k);
    if (!def) throw invalid(`Unknown property \`${k}\`.`);
    if (v === null) delete c.properties[k];
    else c.properties[k] = { value: v, type: def.type };
  }
  return { object: 'contact', id: c.id };
});
on('DELETE', '/contacts/:id', ({ t, p }) => deleted('contact', remove(t.contacts, contactFind(t, decodeURIComponent(p.id)).id).id));
on('GET', '/contacts/:id/segments', ({ t, p, q }) => {
  const c = contactFind(t, decodeURIComponent(p.id));
  return list(t.segments.filter((s) => c.segments.includes(s.id)), q, undefined, { allIfNoLimit: true });
});
on('POST', '/contacts/:id/segments/:sid', ({ t, p }) => {
  const c = contactFind(t, decodeURIComponent(p.id));
  find(t.segments, p.sid, 'Segment');
  if (!c.segments.includes(p.sid)) c.segments.push(p.sid);
  return { id: p.sid };
});
on('DELETE', '/contacts/:id/segments/:sid', ({ t, p }) => {
  const c = contactFind(t, decodeURIComponent(p.id));
  c.segments = c.segments.filter((s) => s !== p.sid);
  return { id: p.sid, deleted: true };
});
on('GET', '/contacts/:id/topics', ({ t, p, q }) => {
  const c = contactFind(t, decodeURIComponent(p.id));
  return list(t.topics.map((tp) => ({ id: tp.id, name: tp.name, description: tp.description, subscription: c.topics[tp.id] ?? tp.default_subscription })), q);
});
on('PATCH', '/contacts/:id/topics', ({ t, p, body }) => {
  const c = contactFind(t, decodeURIComponent(p.id));
  for (const x of body?.topics ?? []) {
    find(t.topics, x.id, 'Topic');
    c.topics[x.id] = x.subscription;
  }
  return { id: c.id };
});
on('GET', '/contact-properties', ({ t, q }) => list(t.properties, q));
on('POST', '/contact-properties', ({ t, body }) => {
  if (!/^\w{1,50}$/.test(body?.key ?? '')) throw invalid('`key`: letters, digits and underscores, up to 50.');
  if (t.properties.some((x) => x.key === body.key)) throw invalid('Property already exists.');
  const x = { id: newId(), key: body.key, type: body.type ?? 'string', fallback_value: body.fallback_value ?? null, created_at: fmt(now()) };
  t.properties.push(x);
  return { object: 'contact_property', id: x.id };
});
on('GET', '/contact-properties/:id', ({ t, p }) => ({ object: 'contact_property', ...find(t.properties, p.id, 'Property') }));
on('PATCH', '/contact-properties/:id', ({ t, p, body }) => {
  const x = find(t.properties, p.id, 'Property');
  x.fallback_value = body?.fallback_value ?? null;
  return { object: 'contact_property', id: x.id };
});
on('DELETE', '/contact-properties/:id', ({ t, p }) => deleted('contact_property', remove(t.properties, p.id, 'Property').id));

// Segments and topics ----------------------------------------------
on('GET', '/segments', ({ t, q }) => list(t.segments, q, undefined, { allIfNoLimit: true }));
on('POST', '/segments', ({ t, body }) => {
  if (!body?.name) throw invalid('Missing `name` field.');
  const s = { id: newId(), name: body.name, created_at: fmt(now()) };
  t.segments.unshift(s);
  return { object: 'segment', id: s.id, name: s.name };
});
on('GET', '/segments/metrics', ({ t }) => ({
  object: 'metrics', totals: { all_contacts: t.contacts.length },
  data: t.segments.map((s) => ({ id: s.id, all_contacts: t.contacts.filter((c) => c.segments.includes(s.id)).length })),
}));
on('GET', '/segments/:id', ({ t, p }) => ({ object: 'segment', ...find(t.segments, p.id, 'Segment') }));
on('PATCH', '/segments/:id', ({ t, p, body }) => {
  const s = find(t.segments, p.id, 'Segment');
  if (body?.name) s.name = body.name;
  return { object: 'segment', id: s.id };
});
on('DELETE', '/segments/:id', ({ t, p }) => {
  const s = remove(t.segments, p.id, 'Segment');
  for (const c of t.contacts) c.segments = c.segments.filter((x) => x !== s.id);
  return deleted('segment', s.id);
});
on('GET', '/topics', ({ t, q }) => list(t.topics, q));
on('POST', '/topics', ({ t, body }) => {
  if (!body?.name || !body?.default_subscription) throw invalid('`name` and `default_subscription` are required.');
  const x = { id: newId(), name: body.name, description: body.description ?? null, default_subscription: body.default_subscription, visibility: 'public', created_at: fmt(now()) };
  t.topics.unshift(x);
  return { object: 'topic', id: x.id };
});
on('GET', '/topics/:id', ({ t, p }) => ({ object: 'topic', ...find(t.topics, p.id, 'Topic') }));
on('PATCH', '/topics/:id', ({ t, p, body }) => {
  const x = find(t.topics, p.id, 'Topic');
  for (const k of ['name', 'description']) if (body?.[k] !== undefined) x[k] = body[k];
  return { object: 'topic', id: x.id };
});
on('DELETE', '/topics/:id', ({ t, p }) => deleted('topic', remove(t.topics, p.id, 'Topic').id));

// Suppressions -----------------------------------------------------
const addSupp = (t, email) => {
  const existing = t.suppressions.find((s) => s.email === email);
  if (existing) return existing;
  const n = now();
  const s = { id: newId(), email, origin: 'manual', source_id: null, created_at: fmt(n), _t: n };
  t.suppressions.unshift(s);
  return s;
};
on('GET', '/suppressions', ({ t, q }) => list(t.suppressions, q));
on('POST', '/suppressions', ({ t, body }) => {
  if (!body?.email) throw invalid('Missing `email` field.');
  return { object: 'suppression', id: addSupp(t, body.email).id };
});
on('POST', '/suppressions/batch/add', ({ t, body }) => {
  const emails = body?.emails ?? [];
  if (!emails.length || emails.length > 100) throw invalid('Between 1 and 100 emails.');
  return { object: 'list', data: emails.map((e) => ({ id: addSupp(t, e).id })) };
});
on('POST', '/suppressions/batch/remove', ({ t, body }) => {
  const ids = body?.ids ?? [];
  if (!ids.length || ids.length > 100) throw invalid('Between 1 and 100 ids.');
  return { object: 'list', data: ids.map((id) => {
    const i = t.suppressions.findIndex((s) => s.id === id);
    if (i >= 0) t.suppressions.splice(i, 1);
    return { id, deleted: i >= 0 };
  }) };
});
on('GET', '/suppressions/:id', ({ t, p }) => {
  const key = decodeURIComponent(p.id);
  const s = t.suppressions.find((x) => x.id === key || x.email === key);
  if (!s) throw notFound('Suppression');
  return { object: 'suppression', ...clean(s) };
});
on('DELETE', '/suppressions/:id', ({ t, p }) => {
  const key = decodeURIComponent(p.id);
  const s = t.suppressions.find((x) => x.id === key || x.email === key);
  if (!s) throw notFound('Suppression');
  remove(t.suppressions, s.id);
  return { object: 'suppression', id: s.id, deleted: true };
});

// Automations and events -------------------------------------------
const autoSummary = (a) => clean(a, ['steps', 'connections', 'runs']);
on('GET', '/automations', ({ t, q }) => list(q.status ? t.automations.filter((a) => a.status === q.status) : t.automations, q, autoSummary));
on('POST', '/automations', ({ t, body }) => {
  if (!body?.name) throw invalid('Missing `name` field.');
  const n = now();
  const a = { id: newId(), name: body.name, status: body.status ?? 'disabled', created_at: fmt(n), updated_at: fmt(n), steps: body.steps ?? [], connections: body.connections ?? [], runs: [], _t: n };
  t.automations.unshift(a);
  return { object: 'automation', id: a.id };
});
on('GET', '/automations/:id', ({ t, p }) => ({ object: 'automation', ...clean(find(t.automations, p.id, 'Automation'), ['runs']) }));
on('PATCH', '/automations/:id', ({ t, p, body }) => {
  const a = find(t.automations, p.id, 'Automation');
  if ((body?.steps || body?.connections) && a.status === 'enabled' && body.status !== 'disabled') throw invalid('Disable the automation before changing its steps.');
  for (const k of ['name', 'status', 'steps', 'connections']) if (body?.[k] !== undefined) a[k] = body[k];
  a.updated_at = fmt(now());
  return { object: 'automation', id: a.id };
});
on('DELETE', '/automations/:id', ({ t, p }) => deleted('automation', remove(t.automations, p.id, 'Automation').id));
on('POST', '/automations/:id/stop', ({ t, p }) => {
  const a = find(t.automations, p.id, 'Automation');
  a.status = 'disabled';
  for (const r of a.runs) if (['running', 'waiting'].includes(r.status)) r.status = 'cancelled';
  return { object: 'automation', id: a.id };
});
on('POST', '/automations/:id/duplicate', ({ t, p }) => {
  const a = find(t.automations, p.id, 'Automation');
  const copy = { ...structuredClone(clean(a, ['runs'])), id: newId(), name: `${a.name} (cópia)`, status: 'disabled', runs: [], _t: now() };
  t.automations.unshift(copy);
  return { object: 'automation', id: copy.id };
});
on('GET', '/automations/:id/runs', ({ t, p, q }) => {
  const a = find(t.automations, p.id, 'Automation');
  return list(q.status ? a.runs.filter((r) => r.status === q.status) : a.runs, q);
});
on('GET', '/automations/:id/runs/:rid', ({ t, p }) => {
  const a = find(t.automations, p.id, 'Automation');
  const r = find(a.runs, p.rid, 'Run');
  const done = ['completed', 'skipped'].includes(r.status);
  return {
    object: 'automation_run', ...clean(r),
    steps: a.steps.map((s, i) => ({ key: s.key, type: s.type, status: done || i < a.steps.length - 1 ? 'completed' : r.status, started_at: r.started_at, completed_at: r.completed_at, output: null, error: r.status === 'failed' && i === a.steps.length - 1 ? { message: 'Template not published' } : null, created_at: r.created_at })),
  };
});
on('POST', '/automations/:id/runs/:rid/cancel', ({ t, p }) => {
  const r = find(find(t.automations, p.id, 'Automation').runs, p.rid, 'Run');
  if (!['running', 'waiting', 'quota_exceeded'].includes(r.status)) throw invalid('Only running runs can be cancelled.');
  r.status = 'cancelled';
  r.completed_at = fmt(now());
  return { object: 'automation_run', id: r.id, status: r.status };
});
const eventFind = (t, key) => t.events.find((e) => e.id === key || e.name === key) ?? (() => { throw notFound('Event'); })();
on('GET', '/events', ({ t, q }) => list(t.events, q));
on('POST', '/events', ({ t, body }) => {
  if (!body?.name) throw invalid('Missing `name` field.');
  if (t.events.some((e) => e.name === body.name)) throw invalid('Event already exists.');
  const n = now();
  const e = { id: newId(), name: body.name, schema: body.schema ?? null, created_at: fmt(n), updated_at: fmt(n), _t: n };
  t.events.unshift(e);
  return { object: 'event', id: e.id };
});
on('POST', '/events/send', ({ t, body, headers }) => idempotent(t, headers, body, () => {
  if (!body?.event || !body?.email) throw invalid('`event` and `email` are required.');
  const n = now();
  for (const a of t.automations) {
    if (a.status === 'enabled' && a.steps.some((s) => s.type === 'trigger' && s.config?.event === body.event)) {
      a.runs.unshift({ id: newId(), status: 'running', started_at: fmt(n), completed_at: null, created_at: fmt(n), _t: n });
    }
  }
  return { object: 'event', event: body.event };
}));
on('GET', '/events/:name', ({ t, p }) => ({ object: 'event', ...clean(eventFind(t, decodeURIComponent(p.name))) }));
on('PATCH', '/events/:name', ({ t, p, body }) => {
  const e = eventFind(t, decodeURIComponent(p.name));
  e.schema = body?.schema ?? null;
  e.updated_at = fmt(now());
  return { object: 'event', id: e.id };
});
on('DELETE', '/events/:name', ({ t, p }) => deleted('event', remove(t.events, eventFind(t, decodeURIComponent(p.name)).id).id));

// Inboxes ----------------------------------------------------------
const inboxOut = (i) => ({
  object: 'inbox', ...clean(i, ['labels', 'threads', 'agent']), drafts: i.drafts.length,
  unread: i.threads.filter((th) => th.folder === 'inbox' && !th.read).length,
  last_received: i.threads.find((th) => th.folder === 'inbox')?.received_at ?? null,
});
const threadOut = (th) => clean(th, ['emails']);
const inboxFind = (t, id) => find(t.inboxes, id, 'Inbox');
const threadFind = (t, p) => find(inboxFind(t, p.id).threads, p.tid, 'Thread');
on('GET', '/inboxes', ({ t, q }) => list(t.inboxes, q, inboxOut));
on('POST', '/inboxes', ({ t, body }) => {
  if (!body?.email_address) throw invalid('Missing `email_address` field.');
  const i = { id: newId(), name: body.name ?? null, email_address: body.email_address, from_name: body.from_name ?? null, created_at: iso(now()), receiving_address: body.forwarding ? `${randomBytes(6).toString('hex')}@inbound.resend.dev` : null, labels: [], threads: [], drafts: [], agent: { object: 'inbox_agent', instructions: null, tone: null, actions: [] } };
  t.inboxes.push(i);
  return { object: 'inbox', id: i.id };
});
on('GET', '/inboxes/:id', ({ t, p }) => inboxOut(inboxFind(t, p.id)));
on('PATCH', '/inboxes/:id', ({ t, p, body }) => {
  const i = inboxFind(t, p.id);
  for (const k of ['name', 'from_name']) if (body?.[k] !== undefined) i[k] = body[k];
  return { object: 'inbox', id: i.id };
});
on('DELETE', '/inboxes/:id', ({ t, p }) => deleted('inbox', remove(t.inboxes, p.id, 'Inbox').id));
on('GET', '/inboxes/:id/threads', ({ t, p, q }) => {
  const folders = csv(q.folders) ?? ['inbox'];
  return list(inboxFind(t, p.id).threads.filter((th) => folders.includes(th.folder)), q, threadOut);
});
on('GET', '/inboxes/:id/threads/search', ({ t, p, q }) => {
  const needle = String(q.query ?? '').toLowerCase();
  if (!needle) throw invalid('Missing `query`.');
  const folders = csv(q.folders);
  const hits = inboxFind(t, p.id).threads.filter((th) => (!folders || folders.includes(th.folder)) && `${th.subject} ${th.from} ${th.emails.map((e) => e.text).join(' ')}`.toLowerCase().includes(needle));
  return list(hits, q, threadOut);
});
on('GET', '/inboxes/:id/threads/:tid', ({ t, p }) => {
  const th = threadFind(t, p);
  return { object: 'inbox_thread', id: th.id, subject: th.subject, folder: th.folder, labels: th.labels, read: th.read };
});
on('PATCH', '/inboxes/:id/threads/:tid', ({ t, p, body }) => {
  const th = threadFind(t, p);
  if (body?.read !== undefined) {
    th.read = body.read;
    for (const e of th.emails) e.read = body.read;
  }
  if (body?.folder) th.folder = body.folder;
  return { object: 'inbox_thread', id: th.id, read: th.read, folder: th.folder };
});
on('DELETE', '/inboxes/:id/threads/:tid', ({ t, p }) => {
  const th = threadFind(t, p);
  th.folder = 'trash';
  return { object: 'inbox_thread', id: th.id, deleted: true };
});
on('GET', '/inboxes/:id/threads/:tid/emails', ({ t, p, q }) => list(threadFind(t, p).emails, q));
on('GET', '/inboxes/:id/threads/:tid/emails/:eid', ({ t, p }) => ({ object: 'inbox_email', ...find(threadFind(t, p).emails, p.eid, 'Email') }));
const outbound = (i, th, body, to) => {
  const n = now();
  const e = { id: newId(), direction: 'outbound', from: i.email_address, to, cc: body.cc ?? [], reply_to: [], subject: `Re: ${th.subject}`, html: body.html ?? null, text: body.text ?? '', attachments: [], read: true, received_at: iso(n) };
  th.emails.push(e);
  th.email_count = th.emails.length;
  th.received_at = e.received_at;
  return e;
};
on('POST', '/inboxes/:id/threads/:tid/emails/:eid/reply', ({ t, p, body }) => {
  const i = inboxFind(t, p.id);
  const th = threadFind(t, p);
  const src = find(th.emails, p.eid, 'Email');
  if (!body?.text && !body?.html) throw invalid('`text` or `html` is required.');
  return { object: 'inbox_email', id: outbound(i, th, body, [src.from]).id };
});
on('POST', '/inboxes/:id/threads/:tid/emails/:eid/forward', ({ t, p, body }) => {
  const i = inboxFind(t, p.id);
  const th = threadFind(t, p);
  find(th.emails, p.eid, 'Email');
  if (!body?.to?.length) throw invalid('Missing `to` field.');
  return { object: 'inbox_email', id: outbound(i, th, body, body.to).id };
});
on('GET', '/inboxes/:id/threads/:tid/labels', ({ t, p }) => ({ object: 'list', data: threadFind(t, p).labels }));
const labelsById = (i, ids) => ids.map((id) => {
  const l = i.labels.find((x) => x.id === id);
  if (!l) throw notFound('Label');
  return { id: l.id, name: l.name, color: l.color };
});
on('POST', '/inboxes/:id/threads/:tid/labels', ({ t, p, body }) => {
  const i = inboxFind(t, p.id);
  const th = threadFind(t, p);
  for (const l of labelsById(i, body?.labels ?? [])) if (!th.labels.some((x) => x.id === l.id)) th.labels.push(l);
  return { object: 'list', data: th.labels };
});
on('PUT', '/inboxes/:id/threads/:tid/labels', ({ t, p, body }) => {
  const i = inboxFind(t, p.id);
  const th = threadFind(t, p);
  th.labels = labelsById(i, body?.labels ?? []);
  return { object: 'list', data: th.labels };
});
on('DELETE', '/inboxes/:id/threads/:tid/labels/:lid', ({ t, p }) => {
  const th = threadFind(t, p);
  th.labels = th.labels.filter((l) => l.id !== p.lid);
  return { object: 'list', data: th.labels };
});
on('GET', '/inboxes/:id/labels', ({ t, p, q }) => list(inboxFind(t, p.id).labels, { limit: 100, ...q }));
on('POST', '/inboxes/:id/labels', ({ t, p, body }) => {
  const i = inboxFind(t, p.id);
  if (!body?.name) throw invalid('Missing `name` field.');
  if (i.labels.some((l) => l.name === body.name)) throw invalid('A label with this name already exists.');
  const l = { id: newId(), name: body.name, color: body.color ?? 'gray', created_at: iso(now()) };
  i.labels.push(l);
  return { object: 'inbox_label', id: l.id };
});
on('PATCH', '/inboxes/:id/labels/:lid', ({ t, p, body }) => {
  const i = inboxFind(t, p.id);
  const l = find(i.labels, p.lid, 'Label');
  if (body?.name && i.labels.some((x) => x.name === body.name && x.id !== l.id)) throw invalid('A label with this name already exists.');
  for (const k of ['name', 'color']) if (body?.[k] !== undefined) l[k] = body[k];
  for (const th of i.threads) for (const x of th.labels) if (x.id === l.id) Object.assign(x, { name: l.name, color: l.color });
  return { object: 'inbox_label', id: l.id };
});
on('DELETE', '/inboxes/:id/labels/:lid', ({ t, p }) => {
  const i = inboxFind(t, p.id);
  remove(i.labels, p.lid, 'Label');
  for (const th of i.threads) th.labels = th.labels.filter((x) => x.id !== p.lid);
  return { object: 'inbox_label', id: p.lid, deleted: true };
});
on('GET', '/inboxes/:id/drafts', ({ t, p, q }) => list(inboxFind(t, p.id).drafts, q));
on('POST', '/inboxes/:id/drafts', ({ t, p, body }) => {
  const i = inboxFind(t, p.id);
  const d = { id: newId(), type: 'standalone', to: body?.to ?? [], cc: body?.cc ?? [], bcc: [], subject: body?.subject ?? null, html: body?.html ?? null, text: body?.text ?? null, snippet: (body?.text ?? '').slice(0, 80), thread_id: null, reply_to_email_id: null, updated_at: iso(now()) };
  i.drafts.unshift(d);
  return { object: 'inbox_draft', id: d.id };
});
on('GET', '/inboxes/:id/drafts/:did', ({ t, p }) => ({ object: 'inbox_draft', ...find(inboxFind(t, p.id).drafts, p.did, 'Draft') }));
on('PATCH', '/inboxes/:id/drafts/:did', ({ t, p, body }) => {
  const d = find(inboxFind(t, p.id).drafts, p.did, 'Draft');
  for (const k of ['to', 'cc', 'subject', 'text', 'html']) if (body?.[k] !== undefined) d[k] = body[k];
  d.snippet = (d.text ?? '').slice(0, 80);
  d.updated_at = iso(now());
  return { object: 'inbox_draft', id: d.id };
});
on('POST', '/inboxes/:id/drafts/:did/send', ({ t, p }) => {
  const i = inboxFind(t, p.id);
  const d = remove(i.drafts, p.did, 'Draft');
  if (!d.to.length) throw invalid('Missing `to` field.');
  const n = now();
  const e = { id: newId(), direction: 'outbound', from: i.email_address, to: d.to, cc: d.cc, reply_to: [], subject: d.subject, html: d.html, text: d.text, attachments: [], read: true, received_at: iso(n) };
  i.threads.unshift({ id: newId(), subject: d.subject, from: i.email_address, to: d.to, cc: d.cc, labels: [], email_count: 1, has_attachment: false, has_draft: false, read: true, received_at: e.received_at, folder: 'sent', emails: [e], _t: n });
  return { object: 'inbox_email', id: e.id };
});
on('DELETE', '/inboxes/:id/drafts/:did', ({ t, p }) => deleted('inbox_draft', remove(inboxFind(t, p.id).drafts, p.did, 'Draft').id));
on('GET', '/inboxes/:id/agent', ({ t, p }) => inboxFind(t, p.id).agent);
on('PATCH', '/inboxes/:id/agent', ({ t, p, body }) => {
  const i = inboxFind(t, p.id);
  if (!body || !Object.keys(body).length) throw invalid('At least one field.');
  for (const k of ['instructions', 'tone', 'actions']) if (body[k] !== undefined) i.agent[k] = body[k];
  return { object: 'inbox_agent', id: i.id };
});

// ---------------------------------------------------------------- server

const json = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', ...headers });
  res.end(body === undefined ? '' : JSON.stringify(body));
};

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString();
  const type = req.headers['content-type'] ?? '';
  if (!raw) return undefined;
  if (type.includes('application/json')) return JSON.parse(raw);
  if (type.includes('x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(raw));
  return { _raw: raw.length };
}

createServer(async (req, res) => {
  const started = now();
  const url = new URL(req.url, `http://${req.headers.host}`);
  const base = `http://${req.headers.host}`;
  const q = Object.fromEntries(url.searchParams);
  const entry = { at: started, method: req.method, path: url.pathname + url.search, route: url.pathname, status: 200, team: null, ms: 0 };
  const done = (status) => {
    entry.status = status;
    entry.ms = now() - started;
    if (!url.pathname.startsWith('/__')) record(entry);
  };

  try {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' });
      return res.end();
    }

    // Control endpoints for the test run (not counted).
    if (url.pathname === '/__mark') {
      const s = summary(q.label ?? 'mark');
      console.log(`══ ${s.label}: ${s.requests} requisições em ${(s.span_ms / 1000).toFixed(1)} s` + (s.rate_limited ? ` · ${s.rate_limited}× 429` : '') + (s.unmocked ? ` · ${s.unmocked} não simuladas` : ''));
      for (const [k, v] of Object.entries(s.by_route)) console.log(`     ${String(v).padStart(4)}  ${k}`);
      return json(res, 200, s);
    }
    if (url.pathname === '/__revoke') {
      if (!teams.has(q.team)) return json(res, 404, { error: 'unknown team' });
      revokedTeams.add(q.team);
      console.log(`══ acesso revogado: ${q.team} (tokens e refresh dão 401 / invalid_grant até entrar de novo)`);
      return json(res, 200, { ok: true });
    }
    if (url.pathname === '/__stats') return json(res, 200, { totals, since_mark: sinceMark.length });
    if (url.pathname === '/__reset') {
      const took = build();
      sinceMark = [];
      console.log(`══ dados recriados em ${took} ms`);
      return json(res, 200, { ok: true });
    }
    if (url.pathname.startsWith('/__files/') || url.pathname.startsWith('/__share/')) {
      res.writeHead(200, { 'Content-Type': url.pathname.startsWith('/__share/') ? 'text/html' : 'application/octet-stream' });
      return res.end(url.pathname.startsWith('/__share/') ? '<h1>Email compartilhado (Resend falsa)</h1>' : 'fake file contents\n');
    }

    // OAuth.
    if (url.pathname === '/oauth/authorize') {
      done(200);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(authorizePage(q));
    }
    if (url.pathname === '/oauth/token' || url.pathname === '/oauth/revoke') {
      const body = (await readBody(req)) ?? {};
      if (url.pathname === '/oauth/revoke') {
        const m = /^rt_.+_([0-9a-f]{12})_/.exec(body.token ?? '');
        if (m && grants.has(m[1])) grants.get(m[1]).revoked = true;
        done(200);
        return json(res, 200, {});
      }
      try {
        const out = oauthToken(body);
        done(200);
        return json(res, 200, out);
      } catch (e) {
        done(e.status ?? 400);
        return json(res, e.status ?? 400, { error: e.name });
      }
    }

    if (!req.headers['user-agent']) {
      done(403);
      return json(res, 403, { name: 'missing_user_agent', message: 'User-Agent header is required (error code: 1010)' });
    }
    const { team: t, scope } = authTeam(req.headers);
    entry.team = t.id;

    const limit = rateLimit(t.id);
    if (!limit.ok) {
      entry.route = 'RATE LIMITED';
      done(429);
      return json(res, 429, { statusCode: 429, name: 'rate_limit_exceeded', message: 'Too many requests. You can only make 10 requests per second.' }, limit.headers);
    }

    const route = routes.find((r) => r.method === req.method && r.re.test(url.pathname));
    if (!route) {
      entry.route = 'UNMOCKED';
      done(404);
      return json(res, 404, { statusCode: 404, name: 'not_found', message: `Fake Resend has no route for ${req.method} ${url.pathname}` }, limit.headers);
    }
    entry.route = route.pattern;
    if (scope !== 'full_access' && !(req.method === 'POST' && ['/emails', '/emails/batch'].includes(route.pattern))) {
      done(401);
      return json(res, 401, { statusCode: 401, name: 'restricted_api_key', message: 'This API key is restricted to only send emails' }, limit.headers);
    }

    const m = route.re.exec(url.pathname);
    const p = Object.fromEntries(route.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    const body = await readBody(req);
    if (LATENCY) await sleep(LATENCY * (0.6 + rand.next() * 0.8));
    settle(t);
    const out = await route.handler({ t, p, q, body, headers: req.headers, base });
    done(200);
    return json(res, 200, out, limit.headers);
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (!(e instanceof HttpError)) console.error(e);
    done(status);
    return json(res, status, { statusCode: status, name: e instanceof HttpError ? e.name : 'internal_server_error', message: e.message });
  }
}).listen(PORT, '0.0.0.0', () => {
  const lan = Object.values(networkInterfaces()).flat().find((i) => i?.family === 'IPv4' && !i.internal)?.address;
  const v = teams.get('team_volume');
  console.log(`Resend falsa em http://localhost:${PORT}${lan ? `  ·  na rede: http://${lan}:${PORT}` : ''}`);
  console.log(`Dados (semente ${SEED}, escala ${SCALE}, ${buildMs} ms): ${v.contacts.length} contatos, ${v.emails.length} emails, ${v.suppressions.length} suppressions, ${v.domains.length} domínios, ${v.inboxes.reduce((s, i) => s + i.threads.length, 0)} threads`);
  console.log(`Latência ~${LATENCY} ms · limite ${RATE} req/s por time · token de ${TOKEN_TTL} s`);
  console.log(`Marcar uma ação: curl -s -X POST "localhost:${PORT}/__mark?label=abrir-app"\n`);
});
