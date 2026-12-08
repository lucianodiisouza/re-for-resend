import { router, useLocalSearchParams } from 'expo-router';
import { ImageOff, X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmailHtml } from '@/components/email-html';
import { Text } from '@/components/text';
import { useBroadcast, useTemplate } from '@/features/audience';
import { useEmail } from '@/features/emails';
import { useReceivedEmail } from '@/features/received';
import { hasRemoteContent, imagesTrusted, senderAddress, trustImages } from '@/features/remote-images';
import { getPreview } from '@/lib/preview';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

// Renders the HTML of a sent or received email, a broadcast, a template or the form being written (`kind`).
// Email HTML is untrusted (see EmailHtml). In sent and received emails, remote images wait for a tap
// (they tell the sender it was opened, and from where), unless the sender is trusted on this device.
export default function Rendered() {
  const { id, kind } = useLocalSearchParams<{ id: string; kind?: 'broadcast' | 'template' | 'draft' | 'received' }>();
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  // iOS shows this as a sheet below the status bar; Android presents it full screen.
  const insets = useSafeAreaInsets();
  const email = useEmail(kind ? undefined : id);
  const draft = kind === 'draft' ? getPreview() : null;
  const broadcast = useBroadcast(kind === 'broadcast' ? id : undefined);
  const template = useTemplate(kind === 'template' ? id : undefined);
  const received = useReceivedEmail(kind === 'received' ? id : undefined);
  const data =
    kind === 'draft'
      ? draft
      : kind === 'received'
        ? received.data
        : kind === 'broadcast'
          ? broadcast.data
          : kind === 'template'
            ? template.data
            : email.data;
  const html = data?.html;
  // Broadcasts, templates and drafts are the user's own content in progress: they load as written.
  const blockable = !kind || kind === 'received';
  const sender = senderAddress((data as { from?: string } | null | undefined)?.from);
  const [loaded, setLoaded] = useState(false);
  const [trusted, setTrusted] = useState(false);
  const images = !blockable || loaded || trusted || imagesTrusted(sender);
  const hasRemote = !!html && hasRemoteContent(html);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: Platform.OS === 'ios' ? 0 : insets.top }}>
      <View style={[styles.bar, { borderColor: t.border }]}>
        <Text variant="header" numberOfLines={1} sensitive={!!data?.subject} style={{ flex: 1 }}>
          {data?.subject || tr('email.rendered')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('email.close')}
          onPress={() => router.back()}
          style={styles.close}>
          <X size={22} color={t.text} strokeWidth={2} />
        </Pressable>
      </View>
      {html ? (
        <>
          {!images && hasRemote && (
            <View style={[styles.images, { backgroundColor: t.surface, borderColor: t.border }]}>
              <ImageOff size={18} color={t.muted} strokeWidth={2} />
              <Text variant="secondary" muted style={{ flexShrink: 1, flexGrow: 1 }}>
                {tr('email.imagesBlocked')}
              </Text>
              <View style={styles.imageActions}>
                {!!sender && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr('email.alwaysImagesFrom', { sender })}
                    onPress={() => {
                      trustImages(sender);
                      setTrusted(true);
                    }}
                    hitSlop={8}
                    style={styles.imageAction}>
                    <Text variant="secondary" muted>
                      {tr('email.alwaysImages')}
                    </Text>
                  </Pressable>
                )}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setLoaded(true)}
                  hitSlop={8}
                  style={styles.imageAction}>
                  <Text variant="secondary" style={{ fontFamily: fonts.medium }}>
                    {tr('email.loadImages')}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
          <EmailHtml key={images ? 'images' : 'blocked'} html={html} blockRemote={!images} />
        </>
      ) : (
        <View style={styles.center}>
          <ActivityIndicator color={t.muted} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 20,
    paddingRight: 8,
    paddingVertical: 4,
    borderBottomWidth: 1,
  },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  images: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 10,
    paddingHorizontal: 20,
    paddingVertical: 4,
    borderBottomWidth: 1,
  },
  imageActions: { flexDirection: 'row', alignItems: 'center', gap: 16, marginLeft: 'auto' },
  imageAction: { minHeight: 44, justifyContent: 'center' },
});
