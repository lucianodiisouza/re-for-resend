import { AndroidImportance, deleteNotificationChannelAsync, setNotificationChannelAsync } from 'expo-notifications';
import { Platform } from 'react-native';

import i18n from '@/i18n';

// Android notification channels (design: pf-AndroidChannels). The relay picks the channel per event
// kind (channelId in the Expo push); the user can then tune sound and pop-up per channel in Settings.
// Names follow the app language, so they are written again on every language switch.
export const CHANNELS = {
  bounces: { importance: AndroidImportance.HIGH, sound: true }, // bounce, complaint, bounce limit: sound and pop-up
  failures: { importance: AndroidImportance.DEFAULT, sound: true }, // failed sends: sound
  inbox: { importance: AndroidImportance.DEFAULT, sound: true }, // inbox.email.received: sound
  domains: { importance: AndroidImportance.LOW, sound: false }, // domain.updated: no sound
  digest: { importance: AndroidImportance.MIN, sound: false }, // do-not-disturb summary: drawer only
} as const;

export type ChannelId = keyof typeof CHANNELS;

export async function setupChannels() {
  if (Platform.OS !== 'android') return;
  await Promise.all(
    (Object.keys(CHANNELS) as ChannelId[]).map((id) =>
      setNotificationChannelAsync(id, {
        name: i18n.t(`alerts.channels.${id}`),
        description: i18n.t(`alerts.channels.${id}Desc`),
        importance: CHANNELS[id].importance,
        // No sound key means the system default; 'default' would be looked up as a bundled file.
        ...(CHANNELS[id].sound ? {} : { sound: null }),
        enableVibrate: CHANNELS[id].sound,
        showBadge: id !== 'digest',
      }),
    ),
  );
  // Modo plantão: its own channel so the user can give it an alarm sound in the system settings. The
  // relay sends on-call pushes here (channelId "oncall").
  await setNotificationChannelAsync('oncall', {
    name: i18n.t('alerts.oncallChannel'),
    importance: AndroidImportance.MAX,
    bypassDnd: true,
    vibrationPattern: [0, 400, 200, 400, 200, 400],
  });
  // The single channel from before the split.
  await deleteNotificationChannelAsync('alerts');
}
