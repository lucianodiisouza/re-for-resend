// Generates the 1200×630 Open Graph images into public/og/<pt|en>/<page>.png with headless Chrome.
// Run locally after changing titles (`npm run og`) and commit the PNGs; Vercel's build doesn't run this.
// CHROME=/path/to/chrome overrides the default macOS location.

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import cfg from '../site.config.mjs';
import { pt, en } from '../src/content.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const docs = (await import('../src/docs.mjs').catch(() => null))?.default(cfg);
const strip = (s) => s.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '');
const esc = (s) => strip(String(s)).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const host = new URL(cfg.siteUrl).host;

function pages(key, t) {
  const list = [
    { k: 'index', kicker: t.landing.pill, title: t.landing.h1, sub: t.landing.lede, hero: true },
    { k: 'privacy', kicker: t.privacy.kicker, title: t.privacy.h1, sub: t.privacy.description },
    { k: 'terms', kicker: t.terms.kicker, title: t.terms.h1, sub: t.terms.description },
    { k: 'support', kicker: t.nav.support, title: t.support.h1, sub: t.support.description },
  ];
  if (docs) {
    const d = docs[key];
    for (const [slug, pg] of Object.entries(d.pages)) {
      list.push({ k: slug === 'index' ? 'docs' : `docs-${slug}`, kicker: d.label, title: pg.title, sub: pg.lead });
    }
  }
  return list;
}

const html = (p, lang) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap">
<style>
*{box-sizing:border-box;margin:0}
html,body{width:1200px;height:630px;overflow:hidden}
body{background:#0B0B0C;color:#F2F2F0;font-family:Geist,system-ui,sans-serif;position:relative;padding:64px 72px;display:flex;flex-direction:column}
body::before{content:'';position:absolute;inset:0;background-image:radial-gradient(rgba(242,242,240,.10) 1px,transparent 1px);background-size:24px 24px;-webkit-mask-image:radial-gradient(ellipse 75% 85% at 80% 30%,#000 10%,transparent 70%)}
body::after{content:'';position:absolute;width:760px;height:760px;right:-220px;top:-260px;border-radius:50%;background:radial-gradient(circle,rgba(232,255,89,.18),transparent 62%)}
.top,.main,.foot{position:relative;z-index:1}
.top{display:flex;align-items:center;justify-content:space-between}
.mark{font-size:56px;font-weight:700;letter-spacing:-.05em;line-height:1}
.mark i{font-style:normal;color:#E8FF59}
.kicker{font-family:'Geist Mono',monospace;font-size:20px;color:#9A9AA2;border:1px solid #26262A;border-radius:999px;padding:10px 20px;display:flex;align-items:center;gap:12px;background:rgba(21,21,23,.7)}
.kicker b{width:10px;height:10px;border-radius:50%;background:#E8FF59;box-shadow:0 0 12px #E8FF59}
.main{margin-top:auto}
h1{font-size:${p.hero ? 84 : 76}px;font-weight:600;letter-spacing:-.035em;line-height:1.02;max-width:${p.hero ? 900 : 980}px}
h1 .c{display:inline-block;width:.2em;height:.2em;background:#E8FF59;margin-left:.06em;border-radius:2px}
p{margin-top:22px;font-size:28px;line-height:1.35;color:#9A9AA2;max-width:900px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.foot{margin-top:40px;display:flex;justify-content:space-between;align-items:center;font-family:'Geist Mono',monospace;font-size:20px;color:#9A9AA2;border-top:1px solid #1E1E21;padding-top:24px}
.foot span:first-child{color:#F2F2F0}
</style></head><body>
<div class="top"><div class="mark">re<i>:</i></div><div class="kicker"><b></b>${esc(p.kicker)}</div></div>
<div class="main"><h1>${esc(p.title).replace(/\.$/, '')}<span class="c"></span></h1><p>${esc(p.sub)}</p></div>
<div class="foot"><span>${host}</span><span>iOS · Android · OAuth · push</span></div>
</body></html>`;

const tmp = mkdtempSync(join(tmpdir(), 're-og-'));
let n = 0;
for (const [key, t] of [['pt', pt(cfg)], ['en', en(cfg)]]) {
  const dir = join(root, 'public/og', key);
  mkdirSync(dir, { recursive: true });
  for (const p of pages(key, t)) {
    const src = join(tmp, `${key}-${p.k}.html`);
    writeFileSync(src, html(p, t.lang));
    execFileSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
      '--window-size=1200,630', '--virtual-time-budget=5000', `--screenshot=${join(dir, `${p.k}.png`)}`, `file://${src}`], { stdio: 'ignore' });
    n++;
  }
}
console.log(`OG images: ${n} written to public/og/`);
