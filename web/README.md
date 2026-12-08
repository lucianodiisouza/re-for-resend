# re: · web

Site of **re:** at `tryre.dev`: landing, docs, privacy, terms, support (PT-BR and English) and the OAuth Client ID Metadata Document (CIMD) that the app uses as its Resend `client_id`.

Small static site with no dependencies, deployed on **Vercel**. `build.mjs` writes `dist/`, and Vercel serves it as static files (`vercel.json`). `serve.mjs` is only for local preview and mimics the same clean URLs and headers.

```bash
npm start
```

Opens on http://localhost:3000 (`PORT` overrides it).

## Structure

| Path | What it is |
|---|---|
| `site.config.mjs` | Name, contact email, dates, store links, relay host, OAuth data. **Every `TODO` lives here.** |
| `src/content.mjs` | All copy, PT-BR and EN. |
| `src/docs.mjs` | Documentation copy, PT-BR and EN (same slugs and h2 ids in both). |
| `scripts/og.mjs` | Generates the Open Graph images (`npm run og`, needs Chrome). |
| `build.mjs` | Layout, pages, CIMD, sitemap. |
| `public/` | CSS, `site.js`, icons and `og/` images. Copied as-is to `dist/`. |
| `vercel.json` | Vercel build (`node build.mjs` → `dist`), `cleanUrls`, and the `/oauth/client.json` headers. |
| `serve.mjs` | Local preview: clean URLs, no redirects. |

Routes:

| URL | Page |
|---|---|
| `/`, `/privacy`, `/terms`, `/support` | PT-BR (the URLs the app opens) |
| `/docs`, `/docs/<slug>` | Docs, PT-BR. `/docs/search.json` is the ⌘K search index |
| `/en/…` | English versions of all of the above |
| `/oauth/client.json` | CIMD (`application/json`, `cache-control: max-age=300`) |
| `/brand/logo.png` | `logo_uri` for Resend's consent screen (256 px, from the app icon) |

Language: PT pages send browsers that don't list Portuguese to `/en/…`, once. The PT · EN switch in the header saves the choice and overrides that. The theme is dark by default, and the moon button toggles light (saved in `localStorage`). The fdbk.online widget is on every page, and the support page links the public board.

## SEO

- Every page: canonical, `hreflang` pt-BR/en/x-default, Open Graph (`og:locale`, site name, 1200×630 image) and `summary_large_image` Twitter card.
- OG images live in `public/og/<pt|en>/<page>.png` (docs pages are `docs-<slug>.png`). After changing a title, run `npm run og` and commit the PNGs. Vercel doesn't generate them. A page without its own image uses its language's landing image.
- JSON-LD: `MobileApplication` + `WebSite` + `FAQPage` on the landing, `FAQPage` on support, `TechArticle` + `BreadcrumbList` on docs.
- `sitemap.xml` lists every page with its hreflang twin and `lastmod`. `404.html` is `noindex`. `site.webmanifest` for install metadata.
- When `appStoreUrl` is set, pages get the `apple-itunes-app` smart banner meta.

## Before going live (TODOs)

Search for `TODO` and `[` placeholders. Values still in brackets show up highlighted in orange on the page.

- `site.config.mjs`: `appStoreUrl` and `playStoreUrl` (buttons point to `#download` while null) and `statusUrl`. `repoUrl` is set (the repository is public) and `relayHost` is `relay.tryre.dev`, live. When the legal texts change, bump `legalUpdated`.
- `src/content.mjs` (HTML comments, not rendered): relay event and log retention; the legal basis for analytics if it becomes opt-in.
- The legal texts are a good-faith draft, not legal advice. Have them reviewed before launch.

## OAuth CIMD

`https://tryre.dev/oauth/client.json` is generated from `site.config.mjs` and follows [Resend's guide](https://resend.com/docs/guides/building-a-resend-oauth-client.md):

- `client_id` is the document's own URL, character for character. **Changing the domain or path creates a new client, and every user has to sign in again.** Treat the URL as permanent.
- Resend doesn't follow redirects: the URL has to answer 200 directly. Don't put a redirect on the apex (no apex → www) and don't move the file.
- `token_endpoint_auth_method: none`, `response_types: ["code"]`, `grant_types` with `authorization_code` and `refresh_token`, and an explicit `scope` (`full_access emails:send`, so a user who picks "Sending access" on the consent screen still completes sign-in).
- `redirect_uris`: `re://oauth/callback` plus two dev redirects, `exp://127.0.0.1:8081/--/oauth/callback` and `exp://localhost:8081/--/oauth/callback`. An Expo Go session on a LAN IP (`exp://192.168.x.x:8081/…`) isn't covered. Add it to `site.config.mjs` if you need it, up to 10 URIs.
- `logo_uri` is on the same host, so the consent screen shows the re: icon. The build fails if the JSON passes 5 KB (today it's ~500 bytes).
- Resend caches the document for 5 min to 24 h (`max-age`, here 300 s). Changes take up to 5 minutes to show up.

Once the site is live:

```bash
curl -si https://tryre.dev/oauth/client.json
```

It has to return `HTTP/2 200` with no `location` and a `client_id` equal to the URL. The app already uses this URL as `OAUTH_CLIENT_ID` (`app/src/lib/config.ts`). A fork hosts its own CIMD and sets `EXPO_PUBLIC_OAUTH_CLIENT_ID` (see the self-host docs page).

## Deploy (Vercel)

The Vercel project `re-web` builds this folder (Root Directory `web`, with an Ignored Build Step `git diff --quiet HEAD^ HEAD -- .` so commits that only touch the app or the relay skip the deploy). Every push to `main` that changes `web/` deploys to production at tryre.dev. `vercel.json` has everything the project needs:

- `framework: null`, no install step, `buildCommand: node build.mjs`, `outputDirectory: dist`.
- `cleanUrls: true`: `privacy.html` answers at `/privacy` (same for `/terms`, `/support`, `/en/…`). Visiting `/privacy.html` redirects 308 to `/privacy`. The app doesn't use `.html`, so that's fine. `trailingSlash` is left at its default, so `/en` and `/en/` both work.
- `/oauth/client.json` goes out with `Content-Type: application/json` and `Cache-Control: public, max-age=300, must-revalidate`. That's 5 minutes, the minimum Resend uses anyway, so a change to the document reaches Resend fast.

### Option A: git import (recommended)

1. Vercel → Add New → Project → import this repository and set Root Directory to `web`.
2. Leave Framework Preset as "Other". The build and output settings come from `vercel.json`, so you don't need to fill anything in.
3. Every push to `main` becomes production. Branches get preview URLs (`*.vercel.app`, `noindex`).

### Option B: Vercel CLI

```bash
npx vercel@latest link
```

```bash
npx vercel@latest --prod
```

`link` creates the project (or attaches to an existing one) and writes `.vercel/`, which is already in `.gitignore`. `--prod` builds with `vercel.json` and publishes. Without `--prod`, it creates a preview.

### Custom domain

In the project: Settings → Domains → Add `tryre.dev` (or `npx vercel@latest domains add tryre.dev re-web`). Vercel suggests adding `www` too. **Make `tryre.dev` the primary domain and set `www.tryre.dev` to redirect to it.** Vercel's default suggestion is the reverse (apex → www), and that breaks the CIMD: Resend doesn't follow redirects, and the `client_id` is `https://tryre.dev/oauth/client.json`.

## DNS for tryre.dev (Namecheap → Domain List → Manage → Advanced DNS)

Set up on 2026-10-17 (apex A and `www` CNAME below, plus the relay records). Namecheap keeps the DNS. You don't need to move nameservers.

| Type | Host | Value | Note |
|---|---|---|---|
| A | `@` | `76.76.21.21` | Vercel's classic IP. Newer projects may show another one (e.g. `216.198.79.1`). **Use whatever the domain card in Vercel shows.** |
| CNAME | `www` | `cname.vercel-dns.com.` | Vercel now shows a per-project value (e.g. `d1d4fc829fe7bc7c.vercel-dns-017.com`). **Prefer the one on the card.** |
| TXT | `_vercel` | value Vercel shows | only if Vercel asks to verify the domain (domain in use by another Vercel account/team) |
| A | `relay` | IP of the server running Coolify | the relay (`relay/`). It's the host the webhooks use (`relayHost` in `site.config.mjs`) |

Before saving:

- Remove the default Namecheap records: the `URL Redirect Record` on `@` and the `CNAME www → parkingpage.namecheap.com`. If they stay, the apex responds with a redirect and the CIMD breaks.
- Don't create an `AAAA` on `@` (Vercel doesn't support IPv6 for domains on external DNS). If you ever create a `CAA`, it has to allow `letsencrypt.org`.

Values checked in Vercel's docs on 2026-10-17 ([add a domain](https://vercel.com/docs/domains/working-with-domains/add-a-domain), [A record and CAA](https://vercel.com/kb/guide/a-record-and-caa-with-vercel)). The domain card in the dashboard is the source of truth.

**Email (optional, if the contact is `@tryre.dev`):** Namecheap's Email Forwarding creates the MX and SPF records. If you send from `tryre.dev` through Resend, add the records the Resend dashboard shows (MX/TXT on `send`, DKIM on `resend._domainkey`).
