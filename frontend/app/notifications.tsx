import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Platform } from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../src/api";
import { useNotifications } from "../src/NotificationsContext";
import { colors, typography, spacing, radius } from "../src/theme";

const ICONS: Record<string, any> = {
  welcome: "sparkles-outline",
  booking_confirmed: "checkmark-circle-outline",
  booking_cancelled: "close-circle-outline",
  booking_rescheduled: "swap-horizontal-outline",
  appointment_reminder: "alarm-outline",
  barber_ready: "cut-outline",
  wallet_low: "wallet-outline",
  wallet_reload: "card-outline",
  wallet_adjusted: "wallet-outline",
  wallet: "wallet-outline",
  referral_reward: "gift-outline",
  membership_updated: "ribbon-outline",
  membership: "ribbon-outline",
  broadcast: "megaphone-outline",
  checkin: "qr-code-outline",
  booking: "calendar-outline",
};

type Prefs = { push_enabled: boolean; events: Record<string, boolean> };

export default function Notifications() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { items, unread, refresh, markRead, markAllRead, loading } = useNotifications();
  const [refreshing, setRefreshing] = useState(false);
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [hasDevice, setHasDevice] = useState<boolean | null>(null);

  // Pull push status so we can show a fallback hint when push isn't active.
  const loadPushStatus = useCallback(async () => {
    try {
      const [p, devs] = await Promise.all([
        api.get("/push/preferences"),
        api.get("/push/devices"),
      ]);
      setPrefs(p.data);
      setHasDevice((devs.data || []).length > 0);
    } catch {
      setPrefs(null);
      setHasDevice(null);
    }
  }, []);

  useFocusEffect(useCallback(() => { refresh(); loadPushStatus(); }, [refresh, loadPushStatus]));

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refresh(), loadPushStatus()]);
    setRefreshing(false);
  };

  const pushDormant =
    Platform.OS === "web" ||
    prefs?.push_enabled === false ||
    (prefs !== null && hasDevice === false);

  const pushHintBody = () => {
    if (Platform.OS === "web") {
      return "You're on the web. Install the mobile app to get push alerts when you're not looking.";
    }
    if (prefs?.push_enabled === false) {
      return "Push is paused. Re-enable in Notification settings to get real-time alerts.";
    }
    if (hasDevice === false) {
      return "No device registered yet. Open Notification settings and allow push to receive alerts.";
    }
    return "";
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: 60 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} />}
      testID="notifications-screen"
    >
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>Inbox</Text>
          {unread > 0 && (
            <View style={styles.countPill}>
              <Text style={styles.countPillText}>{unread} new</Text>
            </View>
          )}
        </View>
        <TouchableOpacity onPress={() => router.push("/notification-preferences")} hitSlop={12} testID="open-notif-prefs">
          <Ionicons name="settings-outline" size={22} color={colors.text} />
        </TouchableOpacity>
      </View>

      {pushDormant && (
        <View style={styles.fallbackBanner} testID="push-fallback-banner">
          <Ionicons name="information-circle-outline" size={18} color={colors.gold} />
          <View style={{ flex: 1 }}>
            <Text style={styles.fallbackTitle}>You're getting in-app alerts only</Text>
            <Text style={styles.fallbackBody}>{pushHintBody()}</Text>
          </View>
          <TouchableOpacity
            style={styles.fallbackCTA}
            onPress={() => router.push("/notification-preferences")}
            testID="fallback-cta"
          >
            <Text style={styles.fallbackCTAText}>Open</Text>
          </TouchableOpacity>
        </View>
      )}

      {unread > 0 && (
        <View style={styles.toolbar}>
          <TouchableOpacity
            onPress={markAllRead}
            style={styles.markAllBtn}
            testID="mark-all-read"
          >
            <Ionicons name="checkmark-done-outline" size={14} color={colors.gold} />
            <Text style={styles.markAllText}>Mark all as read</Text>
          </TouchableOpacity>
        </View>
      )}

      {items.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="notifications-off-outline" size={32} color={colors.textTertiary} />
          <Text style={styles.emptyText}>You're all caught up.</Text>
          <Text style={styles.emptySub}>
            We'll surface booking updates, wallet activity, and live barber alerts here in real time.
          </Text>
        </View>
      ) : (
        <View style={{ paddingHorizontal: spacing.lg, marginTop: spacing.md, gap: 10 }}>
          {items.map((n) => (
            <TouchableOpacity
              key={n.id}
              style={[styles.row, !n.read && styles.rowUnread]}
              onPress={() => markRead(n.id)}
              activeOpacity={0.85}
              testID={`notif-${n.id}`}
            >
              <View style={styles.iconWrap}>
                <Ionicons
                  name={ICONS[n.event || n.type] || "notifications-outline"}
                  size={18}
                  color={colors.gold}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{n.title}</Text>
                <Text style={styles.rowBody}>{n.body}</Text>
                <Text style={styles.rowDate}>{new Date(n.created_at).toLocaleString()}</Text>
              </View>
              {!n.read && <View style={styles.unreadDot} />}
            </TouchableOpacity>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
  },
  headerCenter: { flexDirection: "row", alignItems: "center", gap: 8 },
  headerTitle: { color: colors.text, fontSize: 16, fontWeight: "600" },
  countPill: {
    backgroundColor: colors.gold,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.full,
  },
  countPillText: { color: "#000", fontSize: 10, fontWeight: "800", letterSpacing: 0.3 },
  fallbackBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.bgElevated,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderGold,
  },
  fallbackTitle: { color: colors.text, fontSize: 13, fontWeight: "700" },
  fallbackBody: { color: colors.textSecondary, fontSize: 11, marginTop: 2, lineHeight: 15 },
  fallbackCTA: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderGold,
  },
  fallbackCTAText: { color: colors.gold, fontSize: 11, fontWeight: "700", letterSpacing: 0.4 },
  toolbar: {
    flexDirection: "row",
    justifyContent: "flex-end",
    paddingHorizontal: spacing.lg,
    marginTop: spacing.sm,
  },
  markAllBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderGold,
  },
  markAllText: { color: colors.gold, fontSize: 11, fontWeight: "700", letterSpacing: 0.3 },
  empty: { alignItems: "center", marginTop: 80, gap: 8, paddingHorizontal: spacing.lg },
  emptyText: { color: colors.textSecondary, fontSize: 14 },
  emptySub: { color: colors.textTertiary, fontSize: 12, textAlign: "center", lineHeight: 17 },
  row: {
    flexDirection: "row",
    backgroundColor: colors.bgElevated,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 12,
    alignItems: "flex-start",
  },
  rowUnread: { borderColor: colors.borderGold, backgroundColor: "rgba(212,175,55,0.04)" },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(212,175,55,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { color: colors.text, fontSize: 14, fontWeight: "700" },
  rowBody: { color: colors.textSecondary, fontSize: 13, marginTop: 2 },
  rowDate: { color: colors.textTertiary, fontSize: 11, marginTop: 6 },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.gold,
    marginTop: 6,
  },
});
