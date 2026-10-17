import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';

import { syncDevice } from '@/features/alerts';
import { useLang } from '@/i18n';
import { track } from '@/lib/analytics';

// Alerts show as banners even with the app open: they are the reason the user turned push on.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

type Data = { kind?: string; emailId?: string; domainId?: string };

// Opens what the push was about: the email, the domain, the inbox, or the alerts screen.
function open(data: Data) {
  track('push_opened', { kind: data.kind ?? null, target: data.emailId ? 'email' : data.domainId ? 'domain' : null });
  if (data.emailId) return router.push({ pathname: '/email/[id]', params: { id: data.emailId } });
  if (data.domainId) return router.push({ pathname: '/domain/[id]', params: { id: data.domainId } });
  if (data.kind === 'received') return router.push('/inbox');
  return router.push('/alerts');
}

export function PushBridge() {
  const lang = useLang();

  // The relay writes pushes in the device language, so it hears about every switch.
  useEffect(() => {
    void syncDevice();
  }, [lang]);

  useEffect(() => {
    const last = Notifications.getLastNotificationResponse();
    if (last) open(last.notification.request.content.data as Data);
    const sub = Notifications.addNotificationResponseReceivedListener((r) =>
      open(r.notification.request.content.data as Data),
    );
    return () => sub.remove();
  }, []);

  return null;
}
