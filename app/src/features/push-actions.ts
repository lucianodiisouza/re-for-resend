import { MutationObserver } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { replyToEmail } from '@/api/inboxes';
import { addSuppression, getEmail } from '@/api/resend';
import { teamId } from '@/auth/tokens';
import { teamForRef } from '@/features/alerts';
import i18n from '@/i18n';
import { prefs as kv } from '@/lib/storage';
import { queryClient } from '@/lib/query';

// Actions on alert pushes: "Suprimir endereço" on bounces and spam complaints, inline
// "Responder" on inbox pushes. They run with the user's own token for the team the push
// is about, without opening the app: on iOS the system launches the app in the background and delivers
// the response to the listener below; on Android the background task does.
//
// This module is imported by index.ts, before expo-router, so it is loaded in a background launch too.

export type PushData = {
  subscriptionId?: string;
  teamRef?: string;
  kind?: string;
  count?: number;
  emailId?: string;
  emailIds?: string[];
  // Bounce class per email id ("Permanent/General"), '' where unknown: see features/bounce-reasons.ts.
  reasons?: string[];
  domainId?: string;
  inboxId?: string;
  threadId?: string;
  messageId?: string;
  onCall?: boolean;
};

const TASK = 'push-actions';
const DONE = 'push.handled';
export const ACTION = { suppress: 'suppress', reply: 'reply' } as const;

// Destructive or outgoing actions from the lock screen follow the Face ID switches in Ajustes: on iOS the
// system asks to unlock (Face ID / passcode) before the action runs, as the app does in-app. Android has
// no such option, so with a lock on the button opens the app instead (behind the lock) on what the push
// is about, and the action is done there.
const lockOn = () => kv.get('lock.destructive') === '1' || kv.get('lock.open') === '1';
export const opensAppInstead = (action: string) =>
  Platform.OS === 'android' && lockOn() && (action === ACTION.suppress || action === ACTION.reply);

export async function registerCategories() {
  const auth = lockOn();
  const viaApp = Platform.OS === 'android' && auth;
  const suppress: Notifications.NotificationAction = {
    identifier: ACTION.suppress,
    buttonTitle: i18n.t('push.suppress'),
    options: { isDestructive: true, isAuthenticationRequired: auth, opensAppToForeground: viaApp },
  };
  const reply: Notifications.NotificationAction = {
    identifier: ACTION.reply,
    buttonTitle: i18n.t('push.reply'),
    ...(viaApp
      ? {}
      : { textInput: { placeholder: i18n.t('push.replyPlaceholder'), submitButtonTitle: i18n.t('push.send') } }),
    options: { isAuthenticationRequired: auth, opensAppToForeground: viaApp },
  };
  await Promise.all([
    Notifications.setNotificationCategoryAsync('suppress', [suppress]),
    Notifications.setNotificationCategoryAsync('reply', [reply]),
  ]).catch(() => {});
}

// The same response can reach both the listener and the Android task; it runs once. Also keeps a push
// that was already opened from opening again (getLastNotificationResponse returns it on every sign-in).
export function firstTime(key: string) {
  const seen = (kv.get(DONE) ?? '').split('\n').filter(Boolean);
  if (seen.includes(key)) return false;
  kv.set(DONE, [...seen.slice(-49), key].join('\n'));
  return true;
}

// Mutations run through the shared client so analytics see them like any other (meta.event); props
// carry counts and kinds only, never addresses or text.
function mutate<V, R>(
  meta: { event: string; props?: (v: V) => Record<string, string | number | null> },
  fn: (v: V) => Promise<R>,
  v: V,
) {
  return new MutationObserver(queryClient, { meta: meta as never, mutationFn: fn }).mutate(v);
}

async function suppress({ team, ids }: { team: string; ids: string[] }) {
  const addresses = new Set<string>();
  for (const id of ids) {
    const email = await getEmail(id, team);
    for (const to of email.to) addresses.add(to.toLowerCase());
  }
  for (const a of addresses) await addSuppression(a, team);
  return addresses.size;
}

async function reply({ team, d, text }: { team: string; d: PushData; text: string }) {
  await replyToEmail(d.inboxId!, d.threadId!, d.messageId!, { text }, team);
}

// A quiet local notification with the outcome, since the user never sees the app.
async function report(title: string, body?: string) {
  await Notifications.scheduleNotificationAsync({
    content: { title, body: body ?? '', sound: false, data: { kind: 'action_result' } },
    trigger: Platform.OS === 'android' ? { channelId: 'alerts' } : null,
  }).catch(() => {});
}

export async function handleAction(r: Notifications.NotificationResponse) {
  const action = r.actionIdentifier;
  if (action === Notifications.DEFAULT_ACTION_IDENTIFIER || action === 'expo.modules.notifications.actions.DISMISS')
    return;
  // Android with a lock on: the app opened instead, and push.tsx takes the user there (see above).
  if (opensAppInstead(action)) return;
  const id = r.notification.request.identifier;
  if (!firstTime(`${id}:${action}`)) return;
  const d = (r.notification.request.content.data ?? {}) as PushData;
  const team = d.teamRef ? await teamForRef(d.teamRef) : await teamId();
  if (!team) return;

  try {
    if (action === ACTION.suppress) {
      const ids = d.emailIds?.length ? d.emailIds : d.emailId ? [d.emailId] : [];
      if (!ids.length) return;
      const n = await mutate(
        { event: 'push_suppressed', props: (v: { ids: string[] }) => ({ count: v.ids.length, kind: d.kind ?? null }) },
        suppress,
        { team, ids },
      );
      await Notifications.dismissNotificationAsync(id).catch(() => {});
      await report(i18n.t('push.suppressed', { count: n }));
      void queryClient.invalidateQueries({ queryKey: ['suppressions'] });
    } else if (action === ACTION.reply) {
      const text = r.userText?.trim();
      if (!text || !d.inboxId || !d.threadId || !d.messageId) return;
      await mutate({ event: 'push_replied' }, reply, { team, d, text });
      await Notifications.dismissNotificationAsync(id).catch(() => {});
      await report(i18n.t('push.replied'));
      void queryClient.invalidateQueries({ queryKey: ['thread', d.inboxId, d.threadId] });
    }
  } catch {
    await report(
      i18n.t(action === ACTION.reply ? 'push.replyFailed' : 'push.suppressFailed'),
      i18n.t('push.failedBody'),
    );
  }
}

// Android: action taps while the app is in the background or not running arrive here.
TaskManager.defineTask<Notifications.NotificationTaskPayload>(TASK, async ({ data }) => {
  if (data && typeof data === 'object' && 'actionIdentifier' in data) await handleAction(data);
});
void Notifications.registerTaskAsync(TASK).catch(() => {});

// iOS (any state) and Android (foreground): the response listener, registered as early as possible.
Notifications.addNotificationResponseReceivedListener((r) => void handleAction(r));
