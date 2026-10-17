// Builds the static site into dist/. No dependencies: `node build.mjs`.
// PT-BR lives at /, English at /en/. Pages are written as <name>.html; Vercel's cleanUrls (and
// serve.mjs locally) answer /privacy without a redirect.

import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import cfg from './site.config.mjs';
import { pt, en } from './src/content.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const out = join(root, 'dist');
const cssVersion = createHash('sha1').update(readFileSync(join(root, 'public/styles.css'))).digest('hex').slice(0, 8);

const LOCALES = [
  { t: pt(cfg), prefix: '', other: '/en' },
  { t: en(cfg), prefix: '/en', other: '' },
];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const strip = (s) => s.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '');
const path = (prefix, page) => (page === '' ? `${prefix}/` : `${prefix}/${page}`);
const check = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
const icon = (d, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

// Runs before paint: theme (dark default) and, on PT pages only, a one-time redirect to English
// for browsers that don't list Portuguese. An explicit choice in the language switch wins.
const headScript = (isPt, page) => `<script>
try{var th=localStorage.getItem('re-theme');if(th)document.documentElement.dataset.theme=th;}catch(e){}
${isPt ? `try{if(!localStorage.getItem('re-lang')&&!(navigator.languages||[navigator.language]).some(function(l){return /^pt/i.test(l)}))location.replace('${path('/en', page)}'+location.hash);}catch(e){}` : ''}
</script>`;

const footScript = `<script>
document.querySelectorAll('[data-lang]').forEach(function(a){a.addEventListener('click',function(){try{localStorage.setItem('re-lang',a.dataset.lang)}catch(e){}})});
var tb=document.getElementById('theme');if(tb)tb.addEventListener('click',function(){var r=document.documentElement,n=r.dataset.theme==='light'?'dark':'light';r.dataset.theme=n;try{localStorage.setItem('re-theme',n)}catch(e){}});
</script>`;

function layout({ L, page, title, description, body, hero = false }) {
  const { t, prefix, other } = L;
  const isPt = prefix === '';
  const url = cfg.siteUrl + path(prefix, page);
  const nav = `
    <a class="wordmark" href="${path(prefix, '')}" aria-label="re:">re<span class="colon">:</span></a>
    <nav class="nav" aria-label="${isPt ? 'Principal' : 'Main'}">
      <a href="${path(prefix, '')}#features">${t.nav.features}</a>
      <a href="${path(prefix, '')}#pricing">${t.nav.pricing}</a>
      <a href="${path(prefix, 'support')}"${page === 'support' ? ' aria-current="page"' : ''}>${t.nav.support}</a>
      <a class="lang" href="${path(other, page)}" data-lang="${isPt ? 'en' : 'pt'}" hreflang="${isPt ? 'en' : 'pt-BR'}" aria-label="${isPt ? 'English' : 'Português'}">${isPt ? '<b>PT</b>&nbsp;·&nbsp;EN' : 'PT&nbsp;·&nbsp;<b>EN</b>'}</a>
      <button id="theme" type="button" aria-label="${t.nav.theme}">${icon('M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z', 18)}</button>
      ${hero ? `<a class="btn btn-primary" href="#download">${t.nav.download}</a>` : ''}
    </nav>`;
  const header = `<header class="site-header${hero ? ' dark-band' : ''}"><div class="wrap">${nav}</div></header>`;
  const f = t.footer;
  const footer = `<footer class="site-footer"><div class="wrap">
    <div class="left"><span class="wordmark">re<span class="colon">:</span></span><span>${f.notAffiliated} ${f.owner}</span></div>
    <nav aria-label="Footer">
      <a href="${path(prefix, 'terms')}"${page === 'terms' ? ' aria-current="page"' : ''}>${f.terms}</a>
      <a href="${path(prefix, 'privacy')}"${page === 'privacy' ? ' aria-current="page"' : ''}>${f.privacy}</a>
      <a href="${path(prefix, 'support')}"${page === 'support' ? ' aria-current="page"' : ''}>${f.support}</a>
      <a href="${cfg.feedbackBoardUrl}">${f.feedback}</a>
    </nav>
  </div></footer>`;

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
<meta name="theme-color" content="#0B0B0C">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${cfg.siteUrl}/brand/icon-512.png">
<meta name="twitter:card" content="summary">
<meta name="twitter:site" content="@oprimodev">
<link rel="icon" href="/favicon.png" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap">
<link rel="stylesheet" href="/styles.css?v=${cssVersion}">
${headScript(isPt, page)}
</head>
<body>
<a class="skip" href="#main">${t.nav.skip}</a>
${header}
<main id="main">${body}</main>
${footer}
${footScript}
${cfg.feedbackWidget}
</body>
</html>
`;
}

const bars = (hs) => `<div class="bars" aria-hidden="true">${hs.map((h) => `<i style="height:${h}%"></i>`).join('')}</div>`;

function landing(L) {
  const x = L.t.landing;
  const storeLinks = [cfg.appStoreUrl, cfg.playStoreUrl];
  const pct = (n) => new Intl.NumberFormat(L.t.lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n) + '%';
  const statsL = (s) => `<div class="stats"><div><small>${s.delivered}</small><b>${pct(98.6)}</b></div><div><small>${s.opens}</small><b>${pct(41.3)}</b></div><div><small>Bounce</small><b class="warn">${pct(0.9)}</b></div></div>`;
  const sent = new Intl.NumberFormat(L.t.lang).format(12480);

  const body = `
<div class="hero">
  <div class="wrap">
    <div class="hero-grid" id="download">
      <div class="hero-copy">
        <span class="pill">${x.pill}</span>
        <h1>${x.h1}</h1>
        <p class="lede">${x.lede}</p>
        <div class="stores">
          ${x.stores.map((s, i) => `<a class="store" href="${storeLinks[i] ?? '#download'}"><small>${s.k}</small><span>${s.n}</span></a>`).join('')}
        </div>
        <div class="disclaimer">${storeLinks.every(Boolean) ? '' : `${x.soon} `}${x.disclaimer}</div>
      </div>
      <div class="phone-wrap">
        <div class="phone" role="img" aria-label="${x.mock.alt}">
          <div class="team"><i>P</i>PRIMODEV</div>
          <div class="title"><b>${x.mock.overview}</b><span>7d</span></div>
          <div class="card-d">
            <div class="metric-row"><div><div class="metric-label">${x.mock.sent}</div><div class="metric">${sent}</div></div><span class="delta">+${pct(8.2)}</span></div>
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
</div>

<section class="block" id="features"><div class="wrap">
  <div class="block-head"><div class="kicker">${x.featuresKicker}</div><h2 class="section">${x.featuresH}</h2></div>
  <div class="features">
    ${x.features.map((f) => `<article class="feature"><span class="ico">${icon(f.icon)}</span><h3>${f.t}</h3><p>${f.b}</p><div class="foot">${f.f}</div></article>`).join('')}
  </div>
</div></section>

<section class="push"><div class="wrap"><div class="push-grid">
  <div class="push-copy"><h2 class="section">${x.pushH}</h2><p class="lede">${x.pushP}</p></div>
  <div class="push-demo" aria-hidden="true">
    <div class="notif"><span class="app-ico">re<i>:</i></span><div style="flex:1"><div class="top"><span>${x.notif.t}</span><small>${x.notif.when}</small></div><p>${x.notif.b}</p></div></div>
    <div class="widget">
      <div class="metric-row"><div><div class="metric-label">${x.widget.sent}</div><div class="metric">${sent}</div></div></div>
      ${bars([34, 42, 38, 55, 48, 62, 51, 66, 58, 72, 80, 94])}
      ${statsL(x.mock)}
    </div>
  </div>
</div></div></section>

<section class="block" id="pricing"><div class="wrap">
  <div class="block-head"><div class="kicker">${x.pricingKicker}</div><h2 class="section">${x.pricingH}</h2><p class="lede">${x.pricingP}</p></div>
  <div class="plans">
    ${x.plans.map((p, i) => `<article class="plan${i ? ' pro' : ''}">
      <div class="plan-head"><h3>${p.name}</h3><span class="tag">${p.tag}</span></div>
      <div class="price"><b>${p.price}</b>${p.old ? `<s>${p.old}</s>` : ''}${p.unit ? `<span>${p.unit}</span>` : ''}</div>
      <ul>${p.items.map((it) => `<li>${check}${it}</li>`).join('')}</ul>
      <a class="btn ${i ? 'btn-primary' : 'btn-secondary'}" href="#download">${p.cta}</a>
    </article>`).join('')}
  </div>
  <p class="note">${x.pricingNote}</p>
</div></section>

<section class="block" id="faq" style="padding-top:0"><div class="wrap"><div class="faq-grid">
  <div class="faq-side"><div class="kicker">${x.faqKicker}</div><h2 class="section">${x.faqH}</h2><a class="btn btn-secondary" href="${path(L.prefix, 'support')}">${x.faqMore}</a></div>
  <div class="faq-list">${x.faq.map((q) => `<div><h3>${q.q}</h3><p>${q.a}</p></div>`).join('')}</div>
</div></div></section>`;
  return layout({ L, page: '', title: x.title, description: x.description, body, hero: true });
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

function support(L) {
  const x = L.t.support;
  const mailLink = cfg.contactEmail.startsWith('[')
    ? `<a href="#contact">${icon('M22 7l-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7 M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 18)}<span class="todo">${cfg.contactEmail}</span></a>`
    : `<a class="btn-primary" href="mailto:${cfg.contactEmail}">${icon('M22 7l-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7 M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 18)}<span>${cfg.contactEmail}</span></a>`;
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
    </div>
    <div class="contact-links">
      ${mailLink}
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
  return layout({ L, page: 'support', title: x.title, description: x.description, body });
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
}
write(cfg.cimdPath.slice(1), cimd());
write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${cfg.siteUrl}/sitemap.xml\n`);
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${LOCALES.flatMap((L) => ['', 'privacy', 'terms', 'support'].map((p) => `  <url><loc>${cfg.siteUrl + path(L.prefix, p)}</loc></url>`)).join('\n')}\n</urlset>\n`);

console.log(`Built dist/ · CIMD ${statSync(join(out, cfg.cimdPath)).size} bytes at ${cfg.siteUrl + cfg.cimdPath}`);
