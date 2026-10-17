import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';

import { syncDevice } from '@/features/alerts';
import { registerCategories, type PushData } from '@/features/push-actions';
import { setupChannels } from '@/features/channels';
import { useLang } from '@/i18n';
import { track } from '@/lib/analytics';
import { useLockPref } from '@/lib/biometric';

// Alerts show as banners even with the app open: they are the reason the user turned push on.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

// Opens what the push was about: the thread, the email, the domain, the inbox, or the alerts screen.
function open(r: Notifications.NotificationResponse) {
  if (r.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return; // buttons: push-actions.ts
  const data = r.notification.request.content.data as PushData;
  if (data.kind === 'action_result') return;
  track('push_opened', { kind: data.kind ?? null, target: data.emailId ? 'email' : data.domainId ? 'domain' : null });
  if (data.kind === 'received' && data.inboxId && data.threadId)
    return router.push({ pathname: '/thread/[id]', params: { id: data.threadId, inbox: data.inboxId } });
  if (data.emailId) return router.push({ pathname: '/email/[id]', params: { id: data.emailId } });
  if (data.domainId) return router.push({ pathname: '/domain/[id]', params: { id: data.domainId } });
  if (data.kind === 'received') return router.push('/inbox');
  return router.push('/alerts');
}

export function PushBridge() {
  const lang = useLang();
  const lockOpen = useLockPref('lock.open');
  const lockDestructive = useLockPref('lock.destructive');

  // The relay writes pushes in the device language, so it hears about every switch. Android channel
  // names are in the app language too.
  useEffect(() => {
    void syncDevice();
    void setupChannels();
  }, [lang]);

  // Button titles follow the language; Face ID on the buttons follows the switches in Ajustes.
  useEffect(() => {
    void registerCategories();
  }, [lang, lockOpen, lockDestructive]);

  useEffect(() => {
    const last = Notifications.getLastNotificationResponse();
    if (last) open(last);
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, []);

  return null;
}
