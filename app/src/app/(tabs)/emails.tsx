import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { Search, X } from "lucide-react-native";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { EmailSummary } from "@/api/resend";
import { AddButton } from "@/components/list";
import { ReceivedList } from "@/components/received-list";
import { SkeletonList } from "@/components/skeleton";
import { Text } from "@/components/text";
import { PullRefresh } from "@/components/pull-refresh";
import { Segmented } from "@/components/ui";
import {
  looksLikeId,
  matchesFilter,
  matchesSearch,
  parseApiDate,
  statusColors,
  useEmail,
  useEmails,
  type EmailFilter,
} from "@/features/emails";
import { daysAgo, formatDay, formatTime } from "@/lib/format";
import { useTheme } from "@/theme/theme";
import { fonts, radius } from "@/theme/tokens";

const FILTERS: EmailFilter[] = ["all", "delivered", "problems", "scheduled"];
const isFilter = (v: string | undefined): v is EmailFilter =>
  FILTERS.includes(v as EmailFilter);

type Row = EmailSummary & { ms: number };

export default function Emails() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  // Widgets and links can open the tab on a filter (re://emails?filter=problems), also when it is mounted.
  const { filter: linked, box: linkedBox } = useLocalSearchParams<{
    filter?: string;
    box?: string;
  }>();
  const [box, setBox] = useState<"sent" | "received">(
    linkedBox === "received" ? "received" : "sent",
  );
  const [filter, setFilter] = useState<EmailFilter>(
    isFilter(linked) ? linked : "all",
  );
  const [seenLink, setSeenLink] = useState(linked);
  if (linked !== seenLink) {
    setSeenLink(linked);
    if (isFilter(linked)) setFilter(linked);
  }
  const [seenBox, setSeenBox] = useState(linkedBox);
  if (linkedBox !== seenBox) {
    setSeenBox(linkedBox);
    if (linkedBox === "received" || linkedBox === "sent") setBox(linkedBox);
  }
  const [query, setQuery] = useState("");
  const emails = useEmails();

  const loaded = useMemo<Row[]>(
    () =>
      (emails.data?.pages ?? [])
        .flatMap((p) => p.data)
        .map((e) => ({ ...e, ms: parseApiDate(e.created_at) })),
    [emails.data],
  );
  const narrowed = filter !== "all" || query.trim() !== "";
  const rows = useMemo(
    () =>
      loaded.filter((e) => matchesFilter(e, filter) && matchesSearch(e, query)),
    [loaded, filter, query],
  );

  // A full ID that is not among the loaded pages is fetched directly.
  const idQuery =
    box === "sent" && looksLikeId(query) && !rows.length
      ? query.trim()
      : undefined;
  const byId = useEmail(idQuery);
  const shown = useMemo<Row[]>(
    () =>
      idQuery && byId.data
        ? [{ ...byId.data, ms: parseApiDate(byId.data.created_at) }]
        : rows,
    [idQuery, byId.data, rows],
  );

  const sections = useMemo(() => {
    const out: { title: string; data: Row[] }[] = [];
    for (const r of shown) {
      const d = daysAgo(r.ms);
      const title =
        d === 0
          ? tr("emails.today")
          : d === 1
            ? tr("emails.yesterday")
            : formatDay(r.ms);
      const last = out.at(-1);
      if (last?.title === title) last.data.push(r);
      else out.push({ title, data: [r] });
    }
    return out;
  }, [shown, tr]);

  // Refresh only the first page: refetching every loaded page would spend the team's rate limit.
  async function refresh() {
    qc.setQueryData<InfiniteData<unknown, string | undefined>>(
      ["emails"],
      (d) =>
        d
          ? { pages: d.pages.slice(0, 1), pageParams: d.pageParams.slice(0, 1) }
          : d,
    );
    await emails.refetch();
  }

  const loadMore = () => {
    if (emails.hasNextPage && !emails.isFetchingNextPage)
      emails.fetchNextPage();
  };

  const empty = () => {
    if (emails.isPending || byId.isFetching) return <SkeletonList />;
    if (emails.isError)
      return (
        <View style={styles.empty}>
          <Text muted>{tr("emails.loadError")}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => emails.refetch()}
            hitSlop={8}
          >
            <Text variant="bodyMedium">{tr("emails.retry")}</Text>
          </Pressable>
        </View>
      );
    const msg = idQuery
      ? tr("emails.notFound")
      : narrowed
        ? tr("emails.noMatch")
        : tr("emails.empty");
    return (
      <View style={styles.empty}>
        <Text muted>{msg}</Text>
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.titleRow}>
          <Text variant="screenTitle" accessibilityRole="header">
            {tr("emails.title")}
          </Text>
          <AddButton
            label={tr("compose.title")}
            onPress={() => router.push("/new/email")}
          />
        </View>
        <Segmented
          stretch
          value={box}
          onChange={setBox}
          options={[
            { value: "sent", label: tr("received.sent") },
            { value: "received", label: tr("received.received") },
          ]}
        />
        <View
          style={[
            styles.search,
            { backgroundColor: t.surface, borderColor: t.border },
          ]}
        >
          <Search size={18} color={t.muted} strokeWidth={2} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={tr("emails.search")}
            placeholderTextColor={t.muted}
            accessibilityLabel={tr("emails.searchLabel")}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            clearButtonMode="never"
            style={[styles.input, { color: t.text }]}
            maxFontSizeMultiplier={1.6}
          />
          {!!query && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr("emails.clear")}
              onPress={() => setQuery("")}
              hitSlop={10}
            >
              <X size={16} color={t.muted} strokeWidth={2} />
            </Pressable>
          )}
        </View>
        {box === "sent" && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            {FILTERS.map((f) => {
              const on = f === filter;
              return (
                <Pressable
                  key={f}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => setFilter(f)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: on ? t.selBg : t.surface,
                      borderColor: on ? t.selBg : t.border,
                    },
                  ]}
                >
                  <Text
                    variant="secondary"
                    color={on ? t.selFg : t.text}
                    numberOfLines={1}
                  >
                    {tr(`emails.filter.${f}`)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>

      {box === "received" ? (
        <ReceivedList query={query} />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(r) => r.id}
          stickySectionHeadersEnabled={false}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 24, flexGrow: 1 }}
          refreshControl={<PullRefresh onRefresh={refresh} />}
          onEndReached={narrowed ? undefined : loadMore}
          onEndReachedThreshold={0.5}
          ListEmptyComponent={empty}
          renderSectionHeader={({ section }) => (
            <Text variant="section" style={styles.sectionTitle}>
              {section.title}
            </Text>
          )}
          renderItem={({ item, index, section }) => (
            <EmailRow
              item={item}
              first={index === 0}
              last={index === section.data.length - 1}
              onPress={() =>
                router.push({
                  pathname: "/email/[id]",
                  params: { id: item.id },
                })
              }
            />
          )}
          ListFooterComponent={
            emails.isFetchingNextPage ? (
              <ActivityIndicator color={t.muted} style={{ marginTop: 16 }} />
            ) : narrowed && !idQuery && loaded.length > 0 ? (
              <View style={styles.footer}>
                <Text variant="caption" muted>
                  {tr("emails.searchedPages", { count: loaded.length })}
                </Text>
                {emails.hasNextPage && (
                  <Pressable
                    accessibilityRole="button"
                    onPress={loadMore}
                    hitSlop={8}
                  >
                    <Text variant="bodyMedium">{tr("emails.loadMore")}</Text>
                  </Pressable>
                )}
              </View>
            ) : undefined
          }
        />
      )}
    </View>
  );
}

function EmailRow({
  item,
  first,
  last,
  onPress,
}: {
  item: Row;
  first: boolean;
  last: boolean;
  onPress: () => void;
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const c = statusColors(t, item.last_event);
  const status = tr(`emails.status.${item.last_event}`, {
    defaultValue: item.last_event,
  });
  const when =
    item.last_event === "scheduled" && item.scheduled_at
      ? parseApiDate(item.scheduled_at)
      : item.ms;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.subject}, ${item.to.join(", ")}, ${status}, ${formatTime(when)}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.rowWrap,
        {
          backgroundColor: pressed ? t.fill : t.surface,
          borderColor: t.border,
        },
        first && styles.rowFirst,
        last && styles.rowLast,
      ]}
    >
      <View
        style={[
          styles.row,
          !last && {
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderColor: t.divider,
          },
        ]}
      >
        <View style={[styles.dot, { backgroundColor: c.fg }]} />
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <View style={styles.line}>
            <Text
              variant="bodyMedium"
              sensitive
              numberOfLines={1}
              style={{ flex: 1 }}
            >
              {item.subject || "—"}
            </Text>
            <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
              {formatTime(when)}
            </Text>
          </View>
          <View style={styles.line}>
            <Text
              variant="secondary"
              sensitive
              muted
              numberOfLines={1}
              style={{ flex: 1 }}
            >
              {item.to.join(", ")}
            </Text>
            <Text
              variant="caption"
              color={c.fg}
              style={{ fontFamily: fonts.medium }}
            >
              {status}
            </Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingBottom: 12, gap: 14 },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginRight: -12,
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: radius.input,
    paddingHorizontal: 14,
    minHeight: 44,
  },
  input: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 15,
    paddingVertical: 10,
  },
  chip: {
    borderWidth: 1,
    borderRadius: radius.chip,
    paddingHorizontal: 14,
    minHeight: 36,
    justifyContent: "center",
  },
  sectionTitle: { paddingHorizontal: 30, paddingTop: 12, paddingBottom: 8 },
  rowWrap: {
    marginHorizontal: 16,
    paddingHorizontal: 14,
    borderLeftWidth: 1,
    borderRightWidth: 1,
  },
  rowFirst: {
    borderTopWidth: 1,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
  },
  rowLast: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: radius.card,
    borderBottomRightRadius: radius.card,
  },
  row: {
    flexDirection: "row",
    gap: 12,
    paddingVertical: 12,
    alignItems: "flex-start",
  },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 7 },
  line: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    gap: 8,
  },
  empty: {
    alignItems: "center",
    gap: 12,
    paddingTop: 48,
    paddingHorizontal: 32,
  },
  footer: { alignItems: "center", gap: 10, paddingTop: 16 },
});
