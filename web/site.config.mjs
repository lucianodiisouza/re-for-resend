// Everything the site needs that is not copy. Search the repo for "TODO" before going live.

export default {
  // Canonical origin. The CIMD client_id is derived from it, so treat it as permanent:
  // changing it (or the path below) creates a different OAuth client and every user must sign in again.
  siteUrl: 'https://tryre.dev',
  cimdPath: '/oauth/client.json',

  // Seller is an individual (pessoa física), not a company.
  ownerName: '[NOME COMPLETO]', // TODO: full legal name of the seller
  contactEmail: '[EMAIL DE CONTATO]', // TODO: support/privacy contact, e.g. suporte@tryre.dev
  dpoName: '[NOME DO ENCARREGADO]', // TODO: LGPD encarregado (can be the seller)
  legalUpdated: '[DATA]', // TODO: date the privacy policy and terms take effect, e.g. 2026-11-01
  jurisdiction: '[CIDADE/UF]', // TODO: city/state for the terms' forum clause

  // Store links. Leave null until the listings are public; buttons then point to #download.
  appStoreUrl: null, // TODO: https://apps.apple.com/app/id6823974164
  playStoreUrl: null, // TODO: https://play.google.com/store/apps/details?id=dev.oprimo.re

  // Host the Resend webhooks point at (shown in privacy and support copy).
  relayHost: 'relay.tryre.dev', // TODO: confirm once re-relay has its domain
  statusUrl: null, // TODO: public status page for the relay, if any

  feedbackBoardUrl: 'https://fdbk.online/oprimo/re-for-resend',
  feedbackWidget:
    '<script src="https://fdbk.online/widget.js" data-board="oprimo/re-for-resend" data-color="#E8FF59" defer></script>',
  twitter: 'https://x.com/oprimodev',

  oauth: {
    clientName: 're:',
    // Must match what the app sends. Private-use schemes are exempt from the same-host rule.
    redirectUris: [
      're://oauth/callback',
      'exp://127.0.0.1:8081/--/oauth/callback',
      'exp://localhost:8081/--/oauth/callback',
    ],
    // The app asks for full_access; emails:send is listed so a user who picks "Sending access" on
    // Resend's consent screen still gets a valid grant (the app shows lt-ScopeLimited for it).
    scope: 'full_access emails:send',
  },
};
