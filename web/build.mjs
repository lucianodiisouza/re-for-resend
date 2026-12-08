// Builds the static site into dist/. No dependencies: `node build.mjs`.
// PT-BR lives at /, English at /en/. Pages are written as <name>.html; Vercel's cleanUrls (and
// serve.mjs locally) answer /privacy without a redirect.

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import cfg from './site.config.mjs';
import { pt, en } from './src/content.mjs';

const docsCopy = existsSync(new URL('./src/docs.mjs', import.meta.url)) ? (await import('./src/docs.mjs')).default(cfg) : null;

const root = dirname(fileURLToPath(import.meta.url));
const out = join(root, 'dist');
const hashOf = (f) => createHash('sha1').update(readFileSync(join(root, 'public', f))).digest('hex').slice(0, 8);
const cssVersion = hashOf('styles.css');
const jsVersion = hashOf('site.js');

const LOCALES = [
  { t: pt(cfg), prefix: '', other: '/en', key: 'pt', og: 'pt_BR' },
  { t: en(cfg), prefix: '/en', other: '', key: 'en', og: 'en_US' },
];
const SITE_NAME = 're: for Resend';
const BUILT = new Date().toISOString().slice(0, 10);

// OG images live in public/og/<pt|en>/<page>.png (1200×630, made by `npm run og`). Fall back to the
// language's landing image, then to the app icon.
const ogKey = (page) => (page === '' ? 'index' : page.replace(/\//g, '-'));
function ogImage(L, page) {
  for (const k of [ogKey(page), 'index']) {
    if (existsSync(join(root, 'public/og', L.key, `${k}.png`))) return { url: `${cfg.siteUrl}/og/${L.key}/${k}.png`, w: 1200, h: 630 };
  }
  return { url: `${cfg.siteUrl}/brand/icon-512.png`, w: 512, h: 512 };
}
const PUBLISHER = { '@type': 'Person', name: 'OPrimoDev', url: 'https://oprimo.dev', sameAs: ['https://x.com/oprimodev', 'https://youtube.com/@oprimodev', 'https://github.com/lucianodiisouza', 'https://linkedin.com/in/lucianodiisouza'] };
const faqLd = (items) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: items.map((q) => ({ '@type': 'Question', name: q.q.replace(/<[^>]+>/g, ''), acceptedAnswer: { '@type': 'Answer', text: q.a.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '') } })) });

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const strip = (s) => s.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '');
const path = (prefix, page) => (page === '' ? `${prefix}/` : `${prefix}/${page}`);
const check = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
const icon = (d, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

// Runs before paint: theme (dark default) and, on PT pages only, a one-time redirect to English
// for browsers that don't list Portuguese. An explicit choice in the language switch wins.
const headScript = (isPt, page) => `<script>
document.documentElement.classList.add('js');
try{var th=localStorage.getItem('re-theme');if(th)document.documentElement.dataset.theme=th;}catch(e){}
${isPt ? `try{if(!localStorage.getItem('re-lang')&&!(navigator.languages||[navigator.language]).some(function(l){return /^pt/i.test(l)}))location.replace('${path('/en', page)}'+location.hash);}catch(e){}` : ''}
</script>`;

// Same footer as the other oprimo.dev product sites (dock, engine): brand, product, legal, more apps, more from Primo, social.
const APPS = [
  ['PrimoDock', 'https://dock.oprimo.dev'], ['PrimoEngine', 'https://engine.oprimo.dev'], ['PrimoRec', 'https://rec.oprimo.dev'],
  ['Notchy', 'https://github.com/lucianodiisouza/notchy-desktop-macos'], ['CameraMan', 'https://github.com/lucianodiisouza/camera-man-macos'],
  ['DailyNotch', 'https://github.com/lucianodiisouza/daily-notch-tracker'], ['Recta', 'https://recta.app'], ['FDBK', 'https://fdbk.online'],
];
const PRIMO = ['https://media.oprimo.dev', 'https://aprenda.oprimo.dev', 'https://poker.oprimo.dev', 'https://apps.oprimo.dev', 'https://oprimo.dev'];
const SOCIAL = [
  ['YouTube', 'https://youtube.com/@oprimodev'], ['Instagram', 'https://instagram.com/oprimo.dev'], ['LinkedIn', 'https://linkedin.com/in/lucianodiisouza'],
  ['X', 'https://x.com/oprimodev'], ['TikTok', 'https://tiktok.com/@oprimodev'], ['Bluesky', 'https://bsky.app/profile/oprimo.dev'],
  ['Twitch', 'https://twitch.tv/oprimodev'], ['Threads', 'https://threads.net/@oprimo.dev'],
];
const ext = (href, label, blurb) => `<li><a href="${href}" target="_blank" rel="noopener">${label}</a>${blurb ? `<span class="blurb">${blurb}</span>` : ''}</li>`;

// Easter egg: every "re" in visible text (except inside "Resend") gets <span class="re">, colored by the --re token (styles.css).
// Skips <head>, scripts, SVG, form fields, logo reproductions (.wordmark, .app-ico) and code (.no-re). Entities stay intact.
const VOID = new Set(['meta', 'link', 'br', 'img', 'input', 'hr', 'source', 'wbr']);
const SKIP_TAG = new Set(['head', 'script', 'style', 'svg', 'textarea', 'noscript']);
function subliminal(html) {
  const stack = [];
  return html.split(/(<!--[\s\S]*?-->|<[^>]+>)/).map((tok) => {
    if (!tok || tok.startsWith('<!')) return tok;
    if (tok.startsWith('</')) {
      const name = tok.slice(2, -1).trim().toLowerCase();
      const i = stack.map((e) => e.name).lastIndexOf(name);
      if (i > -1) stack.length = i;
      return tok;
    }
    if (tok.startsWith('<')) {
      const name = (tok.match(/^<([a-z0-9-]+)/i) || [])[1]?.toLowerCase();
      if (!name || VOID.has(name) || tok.endsWith('/>')) return tok;
      const parentSkip = stack.length ? stack[stack.length - 1].skip : false;
      stack.push({ name, skip: parentSkip || SKIP_TAG.has(name) || /class="[^"]*\b(wordmark|app-ico|no-re)\b/.test(tok) });
      return tok;
    }
    if (stack.length && stack[stack.length - 1].skip) return tok;
    // "Resend" is someone else's brand: it is never split.
    const out = tok.split(/(&[#a-z0-9]+;)/i).map((t) => (t.startsWith('&') ? t : t.replace(/resend|re/gi, (m) => (m.length > 2 ? m : `<span class="re">${m}</span>`)))).join('');
    // One wrapper per text run, so flex containers see a single item instead of several spans.
    return out === tok ? tok : `<span class="rr">${out}</span>`;
  }).join('');
}

function layout(opts) {
  return subliminal(layoutRaw(opts));
}

function layoutRaw({ L, page, title, description, body, hero = false, ld = [], type = 'website', docs = false }) {
  const { t, prefix, other } = L;
  const isPt = prefix === '';
  const url = cfg.siteUrl + path(prefix, page);
  const og = ogImage(L, page);
  const nav = `
    <a class="wordmark" href="${path(prefix, '')}" aria-label="re:">re<span class="colon">:</span></a>
    <nav class="nav" aria-label="${isPt ? 'Principal' : 'Main'}">
      <a class="nav-wide" href="${path(prefix, '')}#features">${t.nav.features}</a>
      <a class="nav-wide" href="${path(prefix, '')}#open-source">${t.nav.openSource}</a>
      <a${hero ? ' class="nav-wide"' : ''} href="${path(prefix, 'docs')}"${docs ? ' aria-current="page"' : ''}>${t.nav.docs}</a>
      <a${hero || docs ? ' class="nav-wide"' : ''} href="${path(prefix, 'support')}"${page === 'support' ? ' aria-current="page"' : ''}>${t.nav.support}</a>
      <a class="lang" href="${path(other, page)}" data-lang="${isPt ? 'en' : 'pt'}" hreflang="${isPt ? 'en' : 'pt-BR'}" aria-label="${isPt ? 'PT · EN: English' : 'PT · EN: Português'}">${isPt ? '<b>PT</b>&nbsp;·&nbsp;EN' : 'PT&nbsp;·&nbsp;<b>EN</b>'}</a>
      <button id="theme" type="button" aria-label="${t.nav.theme}"><span class="i-sun">${icon('M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0 M12 2v2 M12 20v2 M4.93 4.93l1.41 1.41 M17.66 17.66l1.41 1.41 M2 12h2 M20 12h2 M6.34 17.66l-1.41 1.41 M19.07 4.93l-1.41 1.41', 18)}</span><span class="i-moon">${icon('M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z', 18)}</span></button>
      ${hero ? `<a class="btn btn-primary" href="#download">${t.nav.download}</a>` : ''}
    </nav>`;
  const header = `<header class="site-header"><div class="wrap">${nav}</div></header>`;
  const f = t.footer;
  const cur = (p) => (page === p ? ' aria-current="page"' : '');
  const footer = `<footer class="site-footer">
  <div class="wrap footer-grid">
    <div class="footer-brand">
      <a class="wordmark" href="${path(prefix, '')}">re<span class="colon">:</span></a>
      <p>${f.tagline}</p>
      <a class="footer-lang" href="${path(other, page)}" data-lang="${isPt ? 'en' : 'pt'}" hreflang="${isPt ? 'en' : 'pt-BR'}">${f.otherLang}</a>
    </div>
    <nav aria-label="${f.product}"><h2>${f.product}</h2><ul>
      <li><a href="${path(prefix, '')}#features">${f.features}</a></li>
      <li><a href="${path(prefix, '')}#open-source">${f.openSource}</a></li>
      <li><a href="${path(prefix, 'docs')}">${t.nav.docs}</a></li>
      <li><a href="${path(prefix, 'support')}"${cur('support')}>${f.support}</a></li>
      <li><a href="${cfg.feedbackBoardUrl}" target="_blank" rel="noopener">${f.feedback}</a></li>
    </ul></nav>
    <nav aria-label="${f.legal}"><h2>${f.legal}</h2><ul>
      <li><a href="${path(prefix, 'terms')}"${cur('terms')}>${f.terms}</a></li>
      <li><a href="${path(prefix, 'privacy')}"${cur('privacy')}>${f.privacy}</a></li>
    </ul></nav>
    <nav aria-label="${f.moreApps}"><h2>${f.moreApps}</h2><ul>${APPS.map(([n, h], i) => ext(h, n, f.apps[i])).join('')}</ul></nav>
    <nav aria-label="${f.morePrimo}"><h2>${f.morePrimo}</h2><ul>${PRIMO.map((h, i) => ext(h, f.primoNames[i], f.primo[i])).join('')}</ul></nav>
  </div>
  <div class="wrap footer-rights">
    <ul class="footer-social" aria-label="${f.social}">${SOCIAL.map(([n, h]) => `<li><a href="${h}" target="_blank" rel="noopener me">${n}</a></li>`).join('')}</ul>
    <p>${f.rights}</p>
  </div>
</footer>`;

  return `<!doctype html>
<html lang="${t.lang}" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="pt-BR" href="${cfg.siteUrl + path('', page)}">
<link rel="alternate" hreflang="en" href="${cfg.siteUrl + path('/en', page)}">
<link rel="alternate" hreflang="x-default" href="${cfg.siteUrl + path('', page)}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta name="theme-color" content="#0B0B0C" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#F5F5F2" media="(prefers-color-scheme: light)">
<meta name="author" content="OPrimoDev">
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:type" content="${type}">
<meta property="og:locale" content="${L.og}">
<meta property="og:locale:alternate" content="${isPt ? 'en_US' : 'pt_BR'}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${og.url}">
<meta property="og:image:width" content="${og.w}">
<meta property="og:image:height" content="${og.h}">
<meta property="og:image:alt" content="${esc(title)}">
<meta name="twitter:card" content="${og.w > og.h ? 'summary_large_image' : 'summary'}">
<meta name="twitter:site" content="@oprimodev">
<meta name="twitter:creator" content="@oprimodev">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${og.url}">
${cfg.appStoreUrl ? `<meta name="apple-itunes-app" content="app-id=${cfg.appStoreUrl.match(/id(\d+)/)?.[1] ?? ''}">\n` : ''}<link rel="icon" href="/favicon.png" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
${ld.map((d) => `<script type="application/ld+json">${JSON.stringify(d).replace(/</g, '\\u003c')}</script>`).join('\n')}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap">
<link rel="stylesheet" href="/styles.css?v=${cssVersion}">
${headScript(isPt && page !== '404', page)}
</head>
<body>
<a class="skip" href="#main">${t.nav.skip}</a>
${header}
<main id="main">${body}</main>
${footer}
<script src="/site.js?v=${jsVersion}" defer></script>
${cfg.feedbackWidget}
</body>
</html>
`;
}

const bars = (hs) => `<div class="bars" aria-hidden="true">${hs.map((h, i) => `<i style="--h:${h}%;--i:${i}"></i>`).join('')}</div>`;

// Simple Icons (CC0): Apple and Android marks for the store badges.
const BRAND = {
  apple: 'M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701',
  android: 'M18.4395 5.5586c-.675 1.1664-1.352 2.3318-2.0274 3.498-.0366-.0155-.0742-.0286-.1113-.043-1.8249-.6957-3.484-.8-4.42-.787-1.8551.0185-3.3544.4643-4.2597.8203-.084-.1494-1.7526-3.021-2.0215-3.4864a1.1451 1.1451 0 0 0-.1406-.1914c-.3312-.364-.9054-.4859-1.379-.203-.475.282-.7136.9361-.3886 1.5019 1.9466 3.3696-.0966-.2158 1.9473 3.3593.0172.031-.4946.2642-1.3926 1.0177C2.8987 12.176.452 14.772 0 18.9902h24c-.119-1.1108-.3686-2.099-.7461-3.0683-.7438-1.9118-1.8435-3.2928-2.7402-4.1836a12.1048 12.1048 0 0 0-2.1309-1.6875c.6594-1.122 1.312-2.2559 1.9649-3.3848.2077-.3615.1886-.7956-.0079-1.1191a1.1001 1.1001 0 0 0-.8515-.5332c-.5225-.0536-.9392.3128-1.0488.5449zm-.0391 8.461c.3944.5926.324 1.3306-.1563 1.6503-.4799.3197-1.188.0985-1.582-.4941-.3944-.5927-.324-1.3307.1563-1.6504.4727-.315 1.1812-.1086 1.582.4941zM7.207 13.5273c.4803.3197.5506 1.0577.1563 1.6504-.394.5926-1.1038.8138-1.584.4941-.48-.3197-.5503-1.0577-.1563-1.6504.4008-.6021 1.1087-.8106 1.584-.4941z',
};
const brand = (d) => `<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>`;

// Decorative webhook stream under the hero. Event names are Resend's; addresses are made up.
const EVENTS = [
  ['email.delivered', 'ok', 'ana@acme.dev', '182ms'], ['email.opened', 'info', 'pedidos@loja.com.br', ''],
  ['email.bounced', 'warn', 'joao@empresa-x.com.br', 'hard'], ['inbox.email.received', 'hi', 'suporte@oprimo.dev', ''],
  ['email.clicked', 'info', 'dev@startup.io', ''], ['domain.updated', 'ok', 'news.oprimo.dev', 'verified'],
  ['email.delivered', 'ok', 'billing@acme.dev', '240ms'], ['email.complained', 'warn', 'promo@loja.com.br', ''],
  ['email.sent', 'neutral', 'time@oprimo.dev', ''], ['email.delivered', 'ok', 'oi@tryre.dev', '96ms'],
];
const ticker = () => {
  const items = EVENTS.map(([e, k, a, m], i) => {
    const s = 7 + i * 4;
    return `<li><time>14:0${2 + Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</time><i class="${k}"></i><b>${e}</b><span>${a}</span>${m ? `<em>${m}</em>` : ''}</li>`;
  }).join('');
  return `<div class="ticker" aria-hidden="true"><div class="ticker-track"><ul>${items}</ul><ul>${items}</ul></div></div>`;
};

// The webhook bodies behind the push section's notifications, one per notification, in the same order.
// Shapes follow Resend's webhook events; ids, people and companies are made up.
const PAYLOADS = (isPt) => [
  { type: 'email.bounced', created_at: '2026-12-08T14:02:11.482Z', data: {
    email_id: '4ef9a417-02e9-4d39-ad75-9611e0fcc33c', from: 'Acme <no-reply@acme.dev>', to: ['joao@empresa-x.com.br'],
    subject: isPt ? 'Confirme seu email' : 'Confirm your email', bounce: { type: 'Permanent', subType: 'General' } } },
  { type: 'inbox.email.received', created_at: '2026-12-08T14:04:37.115Z', data: {
    inbox_id: '7d1c0b52-8f0e-4b9e-a3c1-5a2f6e9d4b10', from: 'ana@parceiro.com.br', to: ['suporte@oprimo.dev'],
    subject: isPt ? 'Re: proposta de parceria' : 'Re: partnership proposal' } },
  { type: 'domain.updated', created_at: '2026-12-08T14:09:02.940Z', data: {
    id: 'd91cd9bd-1176-453e-8fc1-35364d380206', name: 'news.oprimo.dev', status: 'verified' } },
];
// Pretty JSON, with arrays and small objects kept on one line like an API log would show them.
const pretty = (v, ind = '') => {
  if (Array.isArray(v) || (v && typeof v === 'object' && Object.keys(v).length <= 2 && ind)) return JSON.stringify(v).replace(/":/g, '": ').replace(/,"/g, ', "');
  if (!v || typeof v !== 'object') return JSON.stringify(v);
  const next = ind + '  ';
  return `{\n${Object.entries(v).map(([k, x]) => `${next}${JSON.stringify(k)}: ${pretty(x, next)}`).join(',\n')}\n${ind}}`;
};
// Keys, strings and the event type wrapped for color. Escapes as it goes.
const jsonHtml = (o) => pretty(o).replace(/("(?:[^"\\]|\\.)*")(\s*:)?|[^"]+/g, (m, str, colon) => {
  if (!str) return esc(m);
  if (colon) return `<span class="k">${esc(str)}</span>${colon}`;
  return `<span class="${/^"(email|inbox|domain)\./.test(str) ? 't' : 's'}">${esc(str)}</span>`;
});

// "Show original": the landing as the raw message it pretends to be.
const rawMessage = (x, date) => [
  'Return-Path: <bounces@send.tryre.dev>',
  'Authentication-Results: mx.example.com;',
  '       spf=pass smtp.mailfrom=send.tryre.dev;',
  '       dkim=pass header.d=tryre.dev header.s=resend;',
  '       dmarc=pass header.from=tryre.dev',
  'DKIM-Signature: v=1; a=rsa-sha256; c=relaxed/relaxed; d=tryre.dev; s=resend;',
  '       h=from:to:subject:date:message-id; bh=…; b=…',
  'From: re: <no-reply@tryre.dev>',
  `To: ${x.mail.you} <you@example.com>`,
  `Subject: ${x.mail.subj}`,
  `Date: ${date}`,
  'Message-ID: <landing@tryre.dev>',
  'In-Reply-To: <your-question@example.com>',
  'MIME-Version: 1.0',
  'Content-Type: text/plain; charset=utf-8',
  'X-Mailer: re: for Resend',
  '',
  x.h1,
  '',
  x.lede,
  '',
  '-- ',
  `re: · ${x.mail.sig}`,
  cfg.repoUrl || cfg.siteUrl,
].join('\n');

function landing(L) {
  const x = L.t.landing;
  const isPt = L.prefix === '';
  const storeLinks = [cfg.appStoreUrl, cfg.playStoreUrl];
  const pct = (n) => new Intl.NumberFormat(L.t.lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n) + '%';
  const statsL = (s) => `<div class="stats"><div><small>${s.delivered}</small><b>${pct(98.6)}</b></div><div><small>${s.opens}</small><b>${pct(41.3)}</b></div><div><small>Bounce</small><b class="warn">${pct(0.9)}</b></div></div>`;
  const sent = new Intl.NumberFormat(L.t.lang).format(12480);
  const store = (s, i) => {
    const inner = `<span class="store-ico">${brand(i ? BRAND.android : BRAND.apple)}</span><span class="store-t"><small>${s.k}</small><span>${s.n}</span></span>`;
    return storeLinks[i]
      ? `<a class="store" href="${storeLinks[i]}">${inner}</a>`
      : `<span class="store is-soon" aria-disabled="true">${inner}<em>${x.soon}</em></span>`;
  };
  const when = isPt ? ['agora', '2 min', '9 min'] : ['now', '2m', '9m'];
  const notif = (n, i) => `<div class="n-slot"><div class="notif"><span class="app-ico">re<i>:</i></span><div class="n-body"><div class="top"><span>${n.t}</span><small>${when[i] ?? when[2]}</small></div><p>${n.b}</p></div></div></div>`;

  const payloads = PAYLOADS(isPt).map(jsonHtml);

  const body = `
<div class="hero">
  <div class="hero-bg" aria-hidden="true"></div>
  <div class="wrap">
    <div class="hero-grid" id="download">
      <div class="hero-copy">
        <div class="mail-head">
          <div class="mh-from"><span class="app-ico">re<i>:</i></span> <span class="mh-addr no-re">no-reply@tryre.dev</span> <button type="button" class="mh-orig" data-original aria-haspopup="dialog">${x.mail.original}</button></div>
          <dl>
            <div><dt>${x.mail.to}</dt> <dd>${x.mail.you}</dd></div>
            <div><dt>${x.mail.subject}</dt> <dd class="mh-subj">${x.mail.subj}</dd></div>
            <div><dt>${x.mail.date}</dt> <dd><span class="mh-date" data-draft="${x.mail.draft}">${x.mail.now}</span> <span class="auth no-re"><i></i>spf=pass <i></i>dkim=pass <i></i>dmarc=pass</span></dd></div>
          </dl>
          <div class="mh-send done no-re" data-push="${esc(JSON.stringify({ t: x.mail.subj, b: x.h1 }))}">
            <span class="mh-btn" aria-hidden="true" data-send="${x.mail.send}" data-sent="${x.mail.sent}">${x.mail.sent}</span>
            <ol aria-label="${x.mail.status}">${[['queued', '14:02:07'], ['sent', '14:02:08'], ['delivered', '14:02:08']].map(([st, t]) => `<li class="on" data-s="${st}"><i></i>${st} <time>${t}</time></li>`).join(' ')}</ol>
          </div>
        </div>
        <h1>${x.h1.replace(/\.$/, '')}<span class="caret" aria-hidden="true"></span></h1>
        <p class="lede">${x.lede}</p>
        <div class="stores">${x.stores.map(store).join('')}</div>
        <div class="disclaimer">${x.disclaimer}</div>
      </div>
      <div class="phone-wrap" id="phone-wrap">
        <div class="phone" role="img" aria-label="${x.mock.alt}">
          <div class="island" id="island" data-events="${esc(JSON.stringify(x.island))}"><span class="app-ico">re<i>:</i></span><span class="isl-t"><b></b><small></small></span></div>
          <div class="team"><i>P</i>PRIMODEV</div>
          <div class="title"><b>${x.mock.overview}</b><span>7d</span></div>
          <div class="card-d">
            <div class="metric-row"><div><div class="metric-label">${x.mock.sent}</div><div class="metric" data-count="12480">${sent}</div></div><span class="delta">+${pct(8.2)}</span></div>
            ${bars([38, 52, 44, 61, 58, 70, 49, 66, 74, 63, 80, 72, 88, 96])}
            ${statsL(x.mock)}
          </div>
          <div class="sec">${x.mock.attention}</div>
          <div class="alert-row"><span class="dot"></span><span><b>${x.mock.a1}</b><small>@empresa-x.com.br</small></span></div>
          <div class="alert-row"><span class="dot"></span><span><b>news.oprimo.dev</b><small>${x.mock.a2}</small></span></div>
          <div class="cta">${x.mock.cta}</div>
        </div>
      </div>
    </div>
  </div>
  ${ticker()}
</div>

<section class="block" id="features"><div class="wrap">
  <div class="block-head" data-reveal><div class="kicker re-line">${x.api.kicker}</div><h2 class="section">${x.api.h}</h2><p class="lede">${x.api.p}</p></div>
  <!-- Explicit roles: Safari drops table semantics when the mobile layout sets display: block. -->
  <table class="api" data-reveal role="table">
    <thead><tr role="row">${x.api.cols.map((c) => `<th scope="col" role="columnheader">${c}</th>`).join('')}</tr></thead>
    <tbody>${x.api.rows.map(([r, d, w]) => `<tr role="row"><td role="cell"><code class="no-re">${r}</code></td><td role="cell">${d}</td><td role="cell">${w}</td></tr>`).join('')}</tbody>
  </table>
  <p class="note">${x.api.foot}</p>
</div></section>

<section class="push"><div class="wrap"><div class="push-grid">
  <div class="push-copy" data-reveal>
    <div class="kicker re-line">${x.pushKicker}</div>
    <h2 class="section">${x.pushH}</h2><p class="lede">${x.pushP}</p>
    <div class="payload no-re" aria-hidden="true">
      <div class="pl-bar"><span>POST /hook/h_8f2c41e0</span><span class="pl-ok"><i></i>svix-signature · ${x.payloadOk}</span></div>
      <pre id="payload" data-payloads="${esc(JSON.stringify(payloads))}">${payloads[0]}</pre>
    </div>
    <div class="flow" aria-hidden="true"><span>${x.flow[0]}</span><i class="wire"><b></b></i><span class="mono">${cfg.relayHost}</span><i class="wire"><b></b></i><span>${x.flow[2]}</span></div>
  </div>
  <div class="push-demo" aria-hidden="true" data-reveal style="--d:120ms">
    <div class="stack" id="stack" data-when="${esc(JSON.stringify(when))}">${x.island.map(notif).join('')}</div>
    <div class="widget">
      <div class="metric-row"><div><div class="metric-label">${x.widget.sent}</div><div class="metric">${sent}</div></div></div>
      ${bars([34, 42, 38, 55, 48, 62, 51, 66, 58, 72, 80, 94])}
      ${statsL(x.mock)}
    </div>
  </div>
</div></div></section>

<section class="block" id="open-source"><div class="wrap">
  <div class="block-head" data-reveal><div class="kicker re-line">${x.oss.kicker}</div><h2 class="section">${x.oss.h}</h2><p class="lede">${x.oss.p}</p></div>
  <article class="oss-card" data-reveal>
    <div class="oss-head"><h3>${x.oss.card.t}</h3><span class="tag">${x.oss.card.tag}</span></div>
    <ul>${x.oss.card.items.map((it) => `<li>${check}${it}</li>`).join('')}</ul>
    ${cfg.repoUrl ? `<a class="btn btn-primary" href="${cfg.repoUrl}" target="_blank" rel="noopener">${icon(GITHUB_ICON, 18)}<span>${x.oss.repo}</span></a>` : '<!-- TODO: repoUrl in site.config.mjs; the GitHub button shows up once it is set -->'}
  </article>
  <p class="note">${x.oss.note}</p>
</div></section>

<section class="block" id="faq" style="padding-top:0"><div class="wrap"><div class="faq-grid">
  <div class="faq-side" data-reveal><div class="kicker re-line">${x.faqKicker}</div><h2 class="section">${x.faqH}</h2><a class="btn btn-secondary" href="${path(L.prefix, 'support')}">${x.faqMore}</a></div>
  <div class="faq-list">${x.faq.map((q) => `<div><h3>${q.q}</h3><p>${q.a}</p></div>`).join('')}</div>
</div></div></section>`;
  const final = `
<section class="final" id="get"><div class="final-bg" aria-hidden="true"></div><div class="wrap final-in" data-reveal>
  <div class="kicker re-line">${x.final.kicker}</div>
  <h2>${x.final.h.replace(/\.$/, '')}<span class="caret" aria-hidden="true"></span></h2>
  <p class="lede">${x.final.p}</p>
  <div class="stores">${x.stores.map(store).join('')}</div>
  <div class="final-links"><a href="${cfg.twitter}" target="_blank" rel="noopener">${icon('M4 4l16 16 M20 4 4 20', 16)}<span>${x.final.follow}</span></a><a href="${path(L.prefix, 'docs')}">${icon('M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20', 16)}<span>${x.final.docs}</span></a></div>
</div></section>
<dialog class="orig-dlg" id="original" aria-label="${x.mail.originalT}">
  <div class="orig-bar"><b>${x.mail.originalT}</b><button type="button" class="btn btn-secondary" data-close>${x.mail.close}</button></div>
  <pre class="no-re">${esc(rawMessage(x, new Date().toUTCString().replace('GMT', '+0000')))}</pre>
</dialog>`;
  const url = cfg.siteUrl + path(L.prefix, '');
  const ld = [
    { '@context': 'https://schema.org', '@type': 'MobileApplication', name: SITE_NAME, alternateName: 're:', url, description: x.description, inLanguage: L.t.lang,
      operatingSystem: 'iOS, Android', applicationCategory: 'DeveloperApplication', image: `${cfg.siteUrl}/brand/icon-512.png`,
      offers: { '@type': 'Offer', price: '0', priceCurrency: isPt ? 'BRL' : 'USD' }, author: PUBLISHER, publisher: PUBLISHER },
    { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, url: cfg.siteUrl + path(L.prefix, ''), inLanguage: L.t.lang, publisher: PUBLISHER },
    faqLd(x.faq),
  ];
  return layout({ L, page: '', title: x.title, description: x.description, body: body + final, hero: true, ld });
}

function legal(L, page) {
  const x = L.t[page];
  const n = (i) => String(i + 1).padStart(2, '0');
  const body = `<div class="wrap">
  <div class="doc-head"><div class="kicker">${x.kicker}</div><h1>${x.h1}</h1><p>${x.meta}</p></div>
  <div class="doc">
    <nav class="toc" aria-label="${x.toc}"><div class="kicker">${x.toc}</div><ol>
      ${x.sections.map((s, i) => `<li><a href="#${s.id}"><span>${n(i)}</span>${strip(s.t)}</a></li>`).join('')}
    </ol></nav>
    <article>
      <p class="intro">${x.intro}</p>
      ${x.sections.map((s, i) => `<section id="${s.id}">
        <h2><span>${n(i)}</span>${s.t}</h2>
        ${s.p.map((p) => `<p>${p}</p>`).join('')}
        ${s.list ? `<ul class="kv">${s.list.map(([k, d]) => `<li><span>${k}</span><span>${d}</span></li>`).join('')}</ul>` : ''}
      </section>`).join('')}
    </article>
  </div>
</div>`;
  return layout({ L, page, title: x.title, description: x.description, body });
}

const GITHUB_ICON = 'M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4 M9 18c-4.51 2-5-2-7-2';

function support(L) {
  const x = L.t.support;
  const issues = `${cfg.repoUrl}/issues`;
  const status = `<div class="status-card">
      <div class="row"><span>${x.status.name}</span><span class="ok">${x.status.ok}</span></div>
      <p>${x.status.p}</p>
      ${cfg.statusUrl ? `<p><a href="${cfg.statusUrl}">${x.status.link}</a></p>` : '<!-- TODO: statusUrl in site.config.mjs; the "Operacional" label is static until then -->'}
    </div>`;
  const body = `<div class="wrap narrow">
  <div class="support-top">
    <div>
      <h1>${x.h1}</h1>
      <label class="search"><span class="skip">${x.searchLabel}</span>${icon('M21 21l-4.3-4.3 M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0z', 18)}<input id="q" type="search" placeholder="${esc(x.searchPh)}" autocomplete="off"></label>
    </div>
    ${status}
  </div>
  <section aria-labelledby="faq-t">
    <h2 id="faq-t" class="sub" style="margin-bottom:16px">${x.faqH}</h2>
    <div class="faq-acc" id="faq">
      ${x.faq.map((q, i) => `<details${i === 0 ? ' open' : ''}><summary>${q.q}</summary><p>${q.a}</p></details>`).join('')}
    </div>
    <p class="faq-empty" id="faq-empty" hidden>${x.empty}</p>
  </section>
  <section class="contact" id="contact" aria-labelledby="contact-t">
    <div>
      <h2 id="contact-t" class="sub">${x.contactH}</h2>
      <p>${x.contactP}</p>
      <div class="meta">${x.contactMeta}</div>
      <p style="font-size:14px">${x.resendHelp}</p>
      <p style="font-size:14px">${x.direct}</p>
    </div>
    <div class="contact-links">
      <a class="btn-primary" href="${issues}/new/choose">${icon(GITHUB_ICON, 18)}<span>${x.issue}</span><small>GitHub</small></a>
      <a href="${issues}">${icon('M21 21l-4.3-4.3 M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0z', 18)}<span>${x.issues}</span></a>
      <a href="${cfg.feedbackBoardUrl}">${icon('M7.9 20A9 9 0 1 0 4 16.1L2 22Z', 18)}<span>${x.board}</span><small>fdbk.online</small></a>
      <a href="${path(L.prefix, 'privacy')}#${L.prefix ? 'rights' : 'direitos'}">${icon('M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z', 18)}<span>${x.data}</span></a>
    </div>
  </section>
</div>
<script>
(function(){var q=document.getElementById('q'),items=[].slice.call(document.querySelectorAll('#faq details')),empty=document.getElementById('faq-empty');
var norm=function(s){return s.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase()};
q.addEventListener('input',function(){var v=norm(q.value.trim()),n=0;items.forEach(function(d){var hit=!v||norm(d.textContent).indexOf(v)>-1;d.hidden=!hit;if(hit)n++;if(v&&hit)d.open=true});empty.hidden=n>0;});})();
</script>`;
  return layout({ L, page: 'support', title: x.title, description: x.description, body, ld: [faqLd(x.faq)] });
}

// ---- docs ----
// Copy lives in src/docs.mjs. Each page: sidebar (groups), article, "on this page" (from h2 ids), prev/next.
const docsPath = (L, slug) => path(L.prefix, slug === 'index' ? 'docs' : `docs/${slug}`);
const h2s = (html) => [...html.matchAll(/<h2 id="([^"]+)">([\s\S]*?)<\/h2>/g)].map((m) => ({ id: m[1], t: strip(m[2]) }));

function docsPage(L, slug) {
  const d = docsCopy[L.key], ui = L.t.docsUi, pg = d.pages[slug];
  const order = d.groups.flatMap((g) => g.pages);
  const i = order.indexOf(slug), prev = order[i - 1], next = order[i + 1];
  const group = d.groups.find((g) => g.pages.includes(slug));
  const toc = h2s(pg.body);
  const body = pg.body
    .replace(/<h2 id="([^"]+)">([\s\S]*?)<\/h2>/g, '<h2 id="$1"><a class="anchor" href="#$1" aria-hidden="true" tabindex="-1">#</a>$2</h2>')
    .replace(/<pre( data-title="[^"]*")?>/g, (m, t) => `<div class="code"${t ?? ''}><pre>`).replace(/<\/pre>/g, '</pre></div>');
  const side = `<nav class="docs-nav-list" aria-label="${d.label}">${d.groups.map((g) => `<div class="docs-group"><div class="kicker">${g.t}</div><ul>${g.pages.map((s) =>
    `<li><a href="${docsPath(L, s)}"${s === slug ? ' aria-current="page"' : ''}>${d.pages[s].title}</a></li>`).join('')}</ul></div>`).join('')}</nav>`;
  const search = `<button class="docs-search-btn" type="button" data-search="${path(L.prefix, 'docs/search.json')}">${icon('M21 21l-4.3-4.3 M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0z', 16)}<span>${ui.searchPh}</span><kbd>⌘K</kbd></button>`;
  const html = `<div class="wrap docs-wrap">
  <aside class="docs-side">
    ${search}
    <details class="docs-nav" open><summary>${ui.menu}</summary>${side}</details>
  </aside>
  <article class="docs-article">
    <div class="crumbs"><a href="${docsPath(L, 'index')}">Docs</a><span>/</span><span>${group.t}</span></div>
    <h1>${pg.title}</h1>
    <p class="docs-lead">${pg.lead}</p>
    <div class="prose">${body}</div>
    <p class="docs-help">${ui.helpful} <a href="${cfg.repoUrl}/issues/new/choose" target="_blank" rel="noopener">${ui.helpfulLink}</a></p>
    <nav class="pager" aria-label="${ui.prev} / ${ui.next}">
      ${prev ? `<a class="prev" href="${docsPath(L, prev)}"><small>${ui.prev}</small><b>${d.pages[prev].title}</b></a>` : '<span></span>'}
      ${next ? `<a class="next" href="${docsPath(L, next)}"><small>${ui.next}</small><b>${d.pages[next].title}</b></a>` : '<span></span>'}
    </nav>
  </article>
  <aside class="docs-toc">
    ${toc.length ? `<div class="kicker">${ui.onPage}</div><ol>${toc.map((h) => `<li><a href="#${h.id}">${h.t}</a></li>`).join('')}</ol>` : ''}
    <div class="docs-cta"><span class="app-ico">re<i>:</i></span><b>${ui.cta.t}</b><span>${ui.cta.b}</span><a class="btn btn-primary" href="${path(L.prefix, '')}#download">${ui.cta.a}</a></div>
  </aside>
</div>
<dialog class="search-dlg" id="search-dlg" aria-label="${ui.search}">
  <label class="search">${icon('M21 21l-4.3-4.3 M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0z', 18)}<input type="search" placeholder="${esc(ui.searchPh)}" autocomplete="off" aria-label="${esc(ui.search)}"><kbd>esc</kbd></label>
  <ul class="search-res" role="listbox"></ul>
  <p class="search-empty" hidden>${ui.searchEmpty}</p>
</dialog>`;
  const url = cfg.siteUrl + docsPath(L, slug);
  const ld = [
    { '@context': 'https://schema.org', '@type': 'TechArticle', headline: pg.title, description: pg.description, inLanguage: L.t.lang, url, dateModified: BUILT, author: PUBLISHER, publisher: PUBLISHER, isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: cfg.siteUrl } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: SITE_NAME, item: cfg.siteUrl + path(L.prefix, '') },
      { '@type': 'ListItem', position: 2, name: d.label, item: cfg.siteUrl + docsPath(L, 'index') },
      ...(slug === 'index' ? [] : [{ '@type': 'ListItem', position: 3, name: pg.title, item: url }]),
    ] },
  ];
  const page = slug === 'index' ? 'docs' : `docs/${slug}`;
  return layout({ L, page, title: `${pg.title} · ${d.label} · re:`, description: pg.description, body: html, ld, type: 'article', docs: true });
}

// Search index: one entry per page intro and per h2 section. Loaded on demand by site.js.
function docsIndex(L) {
  const d = docsCopy[L.key];
  return JSON.stringify(Object.entries(d.pages).flatMap(([slug, pg]) => {
    const parts = pg.body.split(/(?=<h2 id=")/);
    return parts.map((part) => {
      const m = part.match(/^<h2 id="([^"]+)">([\s\S]*?)<\/h2>/);
      const text = strip(m ? part.slice(m[0].length) : part).replace(/\s+/g, ' ').trim();
      return { p: pg.title, h: m ? strip(m[2]) : '', u: docsPath(L, slug) + (m ? `#${m[1]}` : ''), x: (m ? '' : pg.lead + ' ') + text };
    }).filter((e) => e.h || e.x);
  }));
}

function notFound() {
  const body = `<div class="wrap nf"><div class="kicker">404</div><h1><span class="wordmark">re<span class="colon">:</span></span> 404<span class="caret" aria-hidden="true"></span></h1>
  <p class="lede">Essa página não existe. <span lang="en">This page doesn’t exist.</span></p>
  <div class="nf-links"><a class="btn btn-primary" href="/">tryre.dev</a><a class="btn btn-secondary" href="/docs">Docs</a><a class="btn btn-secondary" href="/en/">English</a></div></div>`;
  return layout({ L: LOCALES[0], page: '404', title: '404 · re:', description: 'Página não encontrada.', body })
    .replace('<meta name="robots" content="index, follow, max-image-preview:large">', '<meta name="robots" content="noindex">');
}

// CIMD: https://resend.com/docs/guides/building-a-resend-oauth-client.md
// client_id must equal the URL it is served from, character for character, with no redirect in between.
function cimd() {
  const doc = {
    client_id: cfg.siteUrl + cfg.cimdPath,
    client_name: cfg.oauth.clientName,
    client_uri: cfg.siteUrl,
    logo_uri: `${cfg.siteUrl}/brand/logo.png`,
    redirect_uris: cfg.oauth.redirectUris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    scope: cfg.oauth.scope,
  };
  const json = JSON.stringify(doc, null, 2) + '\n';
  if (Buffer.byteLength(json) > 5 * 1024) throw new Error('CIMD exceeds 5 KB');
  return json;
}

// ---- write ----
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root, 'public'), out, { recursive: true });

const write = (rel, content) => {
  const file = join(out, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
};

for (const L of LOCALES) {
  const dir = L.prefix.slice(1);
  write(join(dir, 'index.html'), landing(L));
  write(join(dir, 'privacy.html'), legal(L, 'privacy'));
  write(join(dir, 'terms.html'), legal(L, 'terms'));
  write(join(dir, 'support.html'), support(L));
  if (docsCopy) {
    for (const slug of Object.keys(docsCopy[L.key].pages)) write(join(dir, slug === 'index' ? 'docs/index.html' : `docs/${slug}.html`), docsPage(L, slug));
    write(join(dir, 'docs/search.json'), docsIndex(L));
  }
}
write('404.html', notFound());
write('site.webmanifest', JSON.stringify({
  name: SITE_NAME, short_name: 're:', start_url: '/', display: 'standalone', background_color: '#0B0B0C', theme_color: '#0B0B0C',
  icons: [{ src: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }, { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png' }],
}, null, 2));
write(cfg.cimdPath.slice(1), cimd());
write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${cfg.siteUrl}/sitemap.xml\n`);
// Sitemap with hreflang alternates, so Google pairs each PT page with its English twin.
const sitemapPages = ['', 'privacy', 'terms', 'support', ...(docsCopy ? Object.keys(docsCopy.pt.pages).map((s) => (s === 'index' ? 'docs' : `docs/${s}`)) : [])];
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${LOCALES.flatMap((L) => sitemapPages.map((p) => `  <url><loc>${cfg.siteUrl + path(L.prefix, p)}</loc><lastmod>${BUILT}</lastmod>
    <xhtml:link rel="alternate" hreflang="pt-BR" href="${cfg.siteUrl + path('', p)}"/>
    <xhtml:link rel="alternate" hreflang="en" href="${cfg.siteUrl + path('/en', p)}"/>
    <xhtml:link rel="alternate" hreflang="x-default" href="${cfg.siteUrl + path('', p)}"/>
  </url>`)).join('\n')}
</urlset>
`);

console.log(`Built dist/ · CIMD ${statSync(join(out, cfg.cimdPath)).size} bytes at ${cfg.siteUrl + cfg.cimdPath}`);
