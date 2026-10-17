import { Redirect } from 'expo-router';

// The auth session captures the OAuth redirect itself. If the OS also delivers it as a deep link
// (Android Custom Tabs), the router lands here: send it back to the app root.
export default function OAuthCallback() {
  return <Redirect href="/" />;
}
