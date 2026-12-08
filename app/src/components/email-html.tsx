import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { WebView } from 'react-native-webview';

import { track } from '@/lib/analytics';

// Email HTML is untrusted. It renders with no JavaScript, no frames, no forms and no refresh redirects,
// and only a link the user taps leaves the view, in the in-app browser, and only if it is http(s).
//
// originWhitelist must be '*': the library sends any URL outside the list straight to Linking.openURL,
// before onShouldStartLoadWithRequest runs, so a narrower list let any scheme (re://, tel:, other apps)
// open, even with no tap (an iframe or <meta refresh>). The filter below is the only gate.
//
// `blockRemote` keeps remote images, fonts and styles from loading: they tell the sender the email
// was opened, and from where.
export function EmailHtml({ html, blockRemote = false }: { html: string; blockRemote?: boolean }) {
  const remote = blockRemote ? '' : ' https: http:';
  const csp = [
    "default-src 'none'",
    `img-src data: cid:${remote}`,
    `style-src 'unsafe-inline'${remote}`,
    `font-src data:${remote}`,
    "frame-src 'none'",
    "form-action 'none'",
  ].join('; ');
  const doc =
    `<meta http-equiv="Content-Security-Policy" content="${csp}">` +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    // A CSP can't stop a refresh redirect, so it goes from the HTML.
    html.replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh[^>]*>/gi, '');

  return (
    <WebView
      originWhitelist={['*']}
      source={{ html: doc, baseUrl: 'about:blank' }}
      javaScriptEnabled={false}
      setSupportMultipleWindows={false}
      style={{ flex: 1, backgroundColor: '#FFFFFF' }}
      onShouldStartLoadWithRequest={(req) => {
        if (req.url.startsWith('about:')) return true;
        // iOS says whether a tap started it; Android only calls this for the top frame.
        const tapped = req.isTopFrame !== false && (Platform.OS !== 'ios' || req.navigationType === 'click');
        if (tapped && /^https?:\/\//i.test(req.url)) {
          track('link_opened', { target: 'email_link' });
          void WebBrowser.openBrowserAsync(req.url);
        }
        return false;
      }}
    />
  );
}
