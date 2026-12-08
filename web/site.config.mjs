// Everything the site needs that is not copy. Search the repo for "TODO" before going live.

export default {
  // Canonical origin. The CIMD client_id is derived from it, so treat it as permanent:
  // changing it (or the path below) creates a different OAuth client and every user must sign in again.
  siteUrl: 'https://tryre.dev',
  cimdPath: '/oauth/client.json',

  // Seller is an individual (pessoa física) operating as OPrimoDev, not a company.
  ownerName: 'OPrimoDev',
  contactEmail: 'apps@oprimo.dev',
  dpoName: 'OPrimoDev',
  legalUpdated: '2026-12-08', // date the current privacy policy and terms were published

  // Store links. Leave null until the listings are public; buttons then use the beta links below.
  appStoreUrl: null, // TODO: https://apps.apple.com/app/id6823974164
  playStoreUrl: null, // TODO: https://play.google.com/store/apps/details?id=dev.oprimo.re
  // Public TestFlight link (open beta). The iPhone button uses it while appStoreUrl is null.
  testflightUrl: 'https://testflight.apple.com/join/PFABCp8g',
  // Android closed test: a Google Form collects the tester's Google account email, and the invite
  // to the Play closed track goes out by hand. The Android button uses it while playStoreUrl is null.
  androidBetaFormUrl: 'https://forms.gle/ghxuxkSR8gobSRS67',

  // Source code. GitHub links are hidden while this is null.
  repoUrl: 'https://github.com/lucianodiisouza/re-for-resend',

  // Host the Resend webhooks point at (shown in privacy and support copy).
  relayHost: 'relay.tryre.dev',
  statusUrl: null, // TODO: public status page for the relay, if any

  // Footer byline ("A project by OPrimoDev"). Forks: point it at your own page.
  makerUrl: 'https://apps.oprimo.dev',

  feedbackBoardUrl: 'https://fdbk.online/oprimo/re-for-resend',
  feedbackWidget:
    '<script src="https://fdbk.online/widget.js" data-board="oprimo/re-for-resend" data-color="#E8FF59" defer></script>',
  twitter: 'https://x.com/oprimodev',
  // Vercel Web Analytics (cookieless page views). Needs Analytics turned on in the Vercel project; forks on other hosts: false.
  vercelAnalytics: true,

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
