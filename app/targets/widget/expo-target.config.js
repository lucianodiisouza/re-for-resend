// Home screen and lock screen widgets, plus the broadcast Live Activity. The extension never talks to
// the Resend API (refreshing OAuth here could rotate the refresh token under the app and revoke the
// grant): the app writes a summary into the App Group and the extension only reads it.

/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: 'widget',
  name: 'ReWidgets',
  displayName: 're:',
  bundleIdentifier: '.widgets',
  deploymentTarget: '17.0',
  frameworks: ['SwiftUI', 'WidgetKit', 'ActivityKit', 'AppIntents'],
  colors: {
    // Accent rule: lime only on dark surfaces; the configuration sheet is light in light mode.
    $accent: { light: '#111113', dark: '#E8FF59' },
    $widgetBackground: { light: '#FFFFFF', dark: '#151517' },
  },
  entitlements: {
    'com.apple.security.application-groups': config.ios.entitlements['com.apple.security.application-groups'],
  },
});
