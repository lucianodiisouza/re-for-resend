import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";

import { Text } from "@/components/text";
import { useBroadcast, useTemplate } from "@/features/audience";
import { useEmail } from "@/features/emails";
import { useReceivedEmail } from "@/features/received";
import { getPreview } from "@/lib/preview";
import { useTheme } from "@/theme/theme";
import { track } from "@/lib/analytics";

// Renders the HTML of a sent or received email, a broadcast, a template or the form being written (`kind`).
// Email HTML is untrusted: no JavaScript, and any link opens outside the app instead of inside the view.
export default function Rendered() {
  const { id, kind } = useLocalSearchParams<{
    id: string;
    kind?: "broadcast" | "template" | "draft" | "received";
  }>();
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  // iOS shows this as a sheet below the status bar; Android presents it full screen.
  const insets = useSafeAreaInsets();
  const email = useEmail(kind ? undefined : id);
  const draft = kind === "draft" ? getPreview() : null;
  const broadcast = useBroadcast(kind === "broadcast" ? id : undefined);
  const template = useTemplate(kind === "template" ? id : undefined);
  const received = useReceivedEmail(kind === "received" ? id : undefined);
  const data =
    kind === "draft"
      ? draft
      : kind === "received"
        ? received.data
        : kind === "broadcast"
          ? broadcast.data
          : kind === "template"
            ? template.data
            : email.data;
  const html = data?.html;

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: t.bg,
        paddingTop: Platform.OS === "ios" ? 0 : insets.top,
      }}
    >
      <View style={[styles.bar, { borderColor: t.border }]}>
        <Text
          variant="header"
          numberOfLines={1}
          sensitive={!!data?.subject}
          style={{ flex: 1 }}
        >
          {data?.subject || tr("email.rendered")}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr("email.close")}
          onPress={() => router.back()}
          style={styles.close}
        >
          <X size={22} color={t.text} strokeWidth={2} />
        </Pressable>
      </View>
      {html ? (
        <WebView
          originWhitelist={["about:blank"]}
          source={{
            html: `<meta name="viewport" content="width=device-width, initial-scale=1">${html}`,
            baseUrl: "about:blank",
          }}
          javaScriptEnabled={false}
          style={{ flex: 1, backgroundColor: "#FFFFFF" }}
          onShouldStartLoadWithRequest={(req) => {
            if (req.url === "about:blank" || req.url.startsWith("about:"))
              return true;
            if (/^https?:/i.test(req.url)) {
              track("link_opened", { target: "email_link" });
              WebBrowser.openBrowserAsync(req.url);
            }
            return false;
          }}
        />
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
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 20,
    paddingRight: 8,
    paddingVertical: 4,
    borderBottomWidth: 1,
  },
  close: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
});
