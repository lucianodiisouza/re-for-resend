import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useAuth } from '@/auth/auth';
import { teamId } from '@/auth/tokens';
import { syncDevice, teamForRef } from '@/features/alerts';
import { rememberReasons } from '@/features/bounce-reasons';
import { firstTime, opensAppInstead, registerCategories, type PushData } from '@/features/push-actions';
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

// Opens what the push was about: the thread, the email, the domain, the inbox, or the activity feed,
// under the team the push came from (switching to it first). A push from a team that is no longer on
// this device opens nothing.
async function open(r: Notifications.NotificationResponse, switchTeam: (team: string) => Promise<void>) {
  // Buttons run in push-actions.ts, except on Android with a lock on: then they open what the push is about.
  if (r.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER && !opensAppInstead(r.actionIdentifier)) return;
  const data = r.notification.request.content.data as PushData;
  if (data.kind === 'action_result') return;
  if (!firstTime(`${r.notification.request.identifier}:open`)) return;
  rememberReasons(data);
  const team = data.teamRef ? await teamForRef(data.teamRef) : null;
  if (data.teamRef && !team) return;
  if (team && team !== (await teamId())) await switchTeam(team);
  // Several bounces or complaints in one push land on Bounces agrupados instead of the last email.
  const group = Array.isArray(data.emailIds) && data.emailIds.length > 1 ? data.emailIds : null;
  track('push_opened', {
    kind: data.kind ?? null,
    target: group ? 'bounces' : data.emailId ? 'email' : data.domainId ? 'domain' : null,
  });
  const thread = data.kind === 'received' || data.kind === 'assigned';
  if (thread && !(data.inboxId && data.threadId)) return router.push('/inbox');
  // A deleted domain has nothing left to open: the list shows what remains.
  if (data.kind === 'domainDeleted') return router.push('/domains');
  // Activity goes under the target, so back from a push lands on the feed (lt-PushLanding).
  router.push('/activity');
  if (thread && data.inboxId && data.threadId)
    return router.push({
      pathname: '/thread/[id]',
      params: { id: data.threadId, inbox: data.inboxId, ...(data.messageId ? { email: data.messageId } : {}) },
    });
  if (group) return router.push({ pathname: '/bounces', params: { ids: group.join(',') } });
  if (data.emailId) return router.push({ pathname: '/email/[id]', params: { id: data.emailId } });
  if (data.domainId) return router.push({ pathname: '/domain/[id]', params: { id: data.domainId } });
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

  // Bounce reasons arrive only in pushes: keep them from every push seen, opened or not.
  useEffect(() => {
    void Notifications.getPresentedNotificationsAsync()
      .then((list) => list.forEach((n) => rememberReasons(n.request.content.data as PushData)))
      .catch(() => {});
    const sub = Notifications.addNotificationReceivedListener((n) =>
      rememberReasons(n.request.content.data as PushData),
    );
    return () => sub.remove();
  }, []);

  // The latest switchTeam, without re-subscribing (it changes identity when the auth state does).
  const { switchTeam } = useAuth();
  const switchRef = useRef(switchTeam);
  useEffect(() => {
    switchRef.current = switchTeam;
  }, [switchTeam]);

  useEffect(() => {
    const go = (r: Notifications.NotificationResponse) => void open(r, (t) => switchRef.current(t));
    const last = Notifications.getLastNotificationResponse();
    if (last) go(last);
    const sub = Notifications.addNotificationResponseReceivedListener(go);
    return () => sub.remove();
  }, []);

  return null;
}
