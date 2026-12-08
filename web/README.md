# re: · web

Site of **re:** (the official one is at `tryre.dev`): landing, docs, privacy, terms, support (PT-BR and English) and the OAuth Client ID Metadata Document (CIMD) that the app uses as its Resend `client_id`.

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

## Make it yours

A fork that hosts its own site changes `site.config.mjs` (domain, name, contact, store links, relay host,
OAuth redirects) and the copy in `src/content.mjs` and `src/docs.mjs`. Values still in `[brackets]` show up
highlighted in orange on the page, and `TODO` comments mark what's left. The legal texts describe the
official re: and are not legal advice: write your own before you publish.

## OAuth CIMD

`/oauth/client.json` is generated from `site.config.mjs` and follows [Resend's guide](https://resend.com/docs/guides/building-a-resend-oauth-client.md):

- `client_id` is the document's own URL, character for character. **Changing the domain or path creates a new client, and every user has to sign in again.** Treat the URL as permanent.
- Resend doesn't follow redirects: the URL has to answer 200 directly. Don't put a redirect on the apex (no apex → www) and don't move the file.
- `token_endpoint_auth_method: none`, `response_types: ["code"]`, `grant_types` with `authorization_code` and `refresh_token`, and an explicit `scope` (`full_access emails:send`, so a user who picks "Sending access" on the consent screen still completes sign-in).
- `redirect_uris`: your app's scheme (`re://oauth/callback` for the official app) plus two dev redirects, `exp://127.0.0.1:8081/--/oauth/callback` and `exp://localhost:8081/--/oauth/callback`. An Expo Go session on a LAN IP (`exp://192.168.x.x:8081/…`) isn't covered. Add it to `site.config.mjs` if you need it, up to 10 URIs.
- `logo_uri` is on the same host, so the consent screen shows your icon. The build fails if the JSON passes 5 KB (today it's ~500 bytes).
- Resend caches the document for 5 min to 24 h (`max-age`, here 300 s). Changes take up to 5 minutes to show up.

Once your site is live:

```bash
curl -si https://example.com/oauth/client.json
```

It has to return `HTTP/2 200` with no `location` and a `client_id` equal to the URL. Point the app at it with `EXPO_PUBLIC_OAUTH_CLIENT_ID` (see the self-host docs page).

## Deploy

`node build.mjs` writes a plain static site to `dist/`, so any static host works. The host has to:

- answer `/privacy`, `/terms`, `/support` and `/en/…` without `.html` (the app opens those URLs);
- serve `/oauth/client.json` as `application/json` with a 200, never a redirect. A short cache (`max-age=300`) lets a change reach Resend fast.

`vercel.json` already does both on Vercel (`cleanUrls`, the CIMD headers, `buildCommand: node build.mjs`, `outputDirectory: dist`). To deploy there:

1. Vercel → Add New → Project → import your fork and set Root Directory to `web`. Leave Framework Preset as "Other": the rest comes from `vercel.json`.
2. Optional: an Ignored Build Step of `git diff --quiet HEAD^ HEAD -- .` skips deploys for commits that only touch `app/` or `relay/`.
3. Add your domain in Settings → Domains. **Make the apex the primary domain and redirect `www` to it**, not the other way around: Vercel suggests apex → www, and that redirect breaks the CIMD.

At your DNS provider, follow the records the Vercel domain card shows. Remove any parking or redirect records the registrar created on the apex, or the CIMD answers with a redirect.
