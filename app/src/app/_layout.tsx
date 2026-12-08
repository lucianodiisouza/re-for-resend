// First import: i18n initializes before any screen module runs.
import { LangScreen } from '@/i18n';

import { Geist_400Regular, Geist_500Medium, Geist_600SemiBold, Geist_700Bold } from '@expo-google-fonts/geist';
import { GeistMono_400Regular, GeistMono_500Medium } from '@expo-google-fonts/geist-mono';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { router, Stack, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AuthProvider, useAuth } from '@/auth/auth';
import { AnalyticsBridge } from '@/components/analytics';
import { SystemBanner } from '@/components/banner';
import { LockGate } from '@/components/lock';
import { PushBridge } from '@/components/push';
import { AnimatedSplash } from '@/components/splash';
import { ToastHost } from '@/components/toast';
import { onboardingDone } from '@/features/onboarding';
import { LiveActivityBridge } from '@/features/live-activity';
import { clearWidgetSummary, WidgetBridge } from '@/features/widgets';
import { initAnalytics } from '@/lib/analytics';
import { queryClient } from '@/lib/query';
import { ThemeProvider, useTheme } from '@/theme/theme';

SplashScreen.preventAutoHideAsync();
// The plan (cached relay answer, then a fresh one) loads before anything can be gated.
initAnalytics();

export default function RootLayout() {
  const [loaded] = useFonts({
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
    Geist_700Bold,
    GeistMono_400Regular,
    GeistMono_500Medium,
  });

  // Native splash stays up until the fonts are ready; the animated splash takes over from the same frame.
  if (!loaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <AuthProvider>
            <Root />
          </AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

function Root() {
  const { t, scheme } = useTheme();
  const { status, limited } = useAuth();
  const [splash, setSplash] = useState(true);
  const segments = useSegments();
  const inTabs = segments[0] === '(tabs)';

  // First sign-in on this install: onboarding, once the splash has handed over and the tabs are on screen.
  // Right after signing in, the protected stack is still swapping the login screen for the tabs, and a
  // push made in that same render is lost, so it waits for the tabs.
  useEffect(() => {
    if (status === 'signedIn' && !limited && !splash && inTabs && !onboardingDone()) router.push('/onboarding');
  }, [status, limited, splash, inTabs]);

  // Send-only access: when the guards rebuild the stack (cold start, switching to such a team) they can
  // land on the unguarded "access" screen with nothing under it. The send-only home is "limited".
  useEffect(() => {
    if (status !== 'signedIn' || !limited || router.canGoBack()) return;
    if (segments[0] !== 'limited' && segments[0] !== 'oauth') router.replace('/limited');
  }, [status, limited, segments]);

  // Signed out of every team: the widgets go back to "open re:".
  useEffect(() => {
    if (status === 'signedOut') clearWidgetSummary();
  }, [status]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {status !== 'loading' && <AnalyticsBridge />}
      {status !== 'loading' && (
        <Stack
          screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}
          screenLayout={({ children }) => <LangScreen>{children}</LangScreen>}>
          <Stack.Protected guard={status === 'signedIn' && !limited}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="email/[id]" />
            <Stack.Screen name="email/rendered" options={{ presentation: 'modal' }} />
            <Stack.Screen name="email/json" options={{ presentation: 'modal' }} />
            <Stack.Screen name="received/[id]" />
            <Stack.Screen name="new/contact" options={{ presentation: 'modal' }} />
            <Stack.Screen name="mail/compose" options={{ presentation: 'modal' }} />
            <Stack.Screen name="mail/forward" options={{ presentation: 'modal' }} />
            <Stack.Screen name="domain/[id]" />
            <Stack.Screen name="thread/[id]" />
            <Stack.Screen name="settings" />
            <Stack.Screen name="api-keys" />
            <Stack.Screen name="webhooks" />
            <Stack.Screen name="webhook/[id]" />
            <Stack.Screen name="webhook/event" />
            <Stack.Screen name="logs" />
            <Stack.Screen name="broadcasts" />
            <Stack.Screen name="broadcast/[id]" />
            <Stack.Screen name="templates" />
            <Stack.Screen name="template/[id]" />
            <Stack.Screen name="contacts" />
            <Stack.Screen name="contact/[id]" />
            <Stack.Screen name="contact/edit" options={{ presentation: 'modal' }} />
            <Stack.Screen name="contact-properties" />
            <Stack.Screen name="contact-imports" />
            <Stack.Screen name="contact-import/[id]" />
            <Stack.Screen name="new/contact-property" options={{ presentation: 'modal' }} />
            <Stack.Screen name="new/contact-import" options={{ presentation: 'modal' }} />
            <Stack.Screen name="segments" />
            <Stack.Screen name="suppressions" />
            <Stack.Screen name="new/broadcast" options={{ presentation: 'modal' }} />
            <Stack.Screen name="new/api-key" options={{ presentation: 'modal' }} />
            <Stack.Screen name="new/domain" options={{ presentation: 'modal' }} />
            <Stack.Screen name="new/webhook" options={{ presentation: 'modal' }} />
            <Stack.Screen name="new/suppressions" options={{ presentation: 'modal' }} />
            <Stack.Screen name="new/automation" options={{ presentation: 'modal' }} />
            <Stack.Screen name="new/automation-step" options={{ presentation: 'modal' }} />
            <Stack.Screen name="new/event" options={{ presentation: 'modal' }} />
            <Stack.Screen name="new/event-send" options={{ presentation: 'modal' }} />
            <Stack.Screen name="new/template" options={{ presentation: 'modal' }} />
            <Stack.Screen name="new/template-test" options={{ presentation: 'modal' }} />
            <Stack.Screen name="usage" />
            <Stack.Screen name="activity" />
            <Stack.Screen name="bounces" />
            <Stack.Screen name="alerts" />
            <Stack.Screen
              name="teams"
              options={{ presentation: 'formSheet', sheetAllowedDetents: 'fitToContents', sheetGrabberVisible: true }}
            />
            <Stack.Screen name="language" />
            <Stack.Screen name="about" />
            <Stack.Screen name="licenses" />
            <Stack.Screen name="whats-new" />
            <Stack.Screen name="app-icon" />
            <Stack.Screen name="widgets" />
            <Stack.Screen name="inboxes" />
            <Stack.Screen name="new/inbox" options={{ presentation: 'modal' }} />
            <Stack.Screen name="labels" />
            <Stack.Screen name="inbox-agent" options={{ presentation: 'modal' }} />
            <Stack.Screen name="relay" />
            <Stack.Screen name="connected-apps" />
            <Stack.Screen name="automations" />
            <Stack.Screen name="automation/[id]" />
            <Stack.Screen name="automation/run" />
            <Stack.Screen name="events" />
            <Stack.Screen name="onboarding" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
          </Stack.Protected>
          <Stack.Protected guard={status === 'signedIn' && limited}>
            <Stack.Screen name="limited" />
          </Stack.Protected>
          {/* Sending works with either scope. */}
          <Stack.Protected guard={status === 'signedIn'}>
            <Stack.Screen name="new/email" options={{ presentation: 'modal' }} />
          </Stack.Protected>
          <Stack.Protected guard={status === 'signedOut'}>
            <Stack.Screen name="login" options={{ animation: 'fade' }} />
          </Stack.Protected>
          {/* Also opened from the login screen after the consent was denied. */}
          <Stack.Screen name="access" />
          <Stack.Screen name="oauth/callback" />
        </Stack>
      )}
      {status === 'signedIn' && <PushBridge />}
      {status === 'signedIn' && !limited && <WidgetBridge />}
      {status === 'signedIn' && !limited && <LiveActivityBridge />}
      {status === 'signedIn' && <LockGate />}
      {status === 'signedIn' && <SystemBanner />}
      <ToastHost />
      {splash && <AnimatedSplash onDone={() => setSplash(false)} />}
    </View>
  );
}
