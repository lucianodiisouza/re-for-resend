# Security

re: signs in with an OAuth grant that can have `full_access` to a Resend account, and the relay holds
webhook signing secrets. Please report problems privately.

## Reporting

Use GitHub's private reporting: **[Report a vulnerability](https://github.com/lucianodiisouza/re-for-resend/security/advisories/new)**
(Security tab → Report a vulnerability). Include what you found, how to reproduce it and what it
exposes. Please don't open a public issue or post about it until a fix has shipped.

If you can't use GitHub, email apps@oprimo.dev with "security" in the subject.

You'll get an answer within 3 business days. Once a fix is out, we're happy to credit you in the release
notes if you want.

## In scope

- `app/`: token storage, the OAuth flow, deep links (`re://`), anything that could leak a token or act
  on a Resend account without the user's intent. Also the email renderer (script, link or remote
  content that gets past it) and the Face ID lock (content or actions reachable without unlocking).
- `relay/` and `relay.tryre.dev`: device authentication, webhook signature checks, one device reading
  another's events, data that outlives "erase my data".
- `web/` and `tryre.dev`: the OAuth client metadata document at `/oauth/client.json`.

## Out of scope

- Resend itself (`resend.com`, `api.resend.com`): report to Resend.
- Denial of service by volume, and reports from automated scanners without a working impact.
