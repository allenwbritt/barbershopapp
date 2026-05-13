import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../src/api";
import { colors, typography, spacing, radius } from "../src/theme";
import { usePushRegistration } from "../src/usePushRegistration";

type Prefs = {
  push_enabled: boolean;
  events: Record<string, boolean>;
  available_events: string[];
};

const EVENT_META: Record<string, { title: string; subtitle: string; icon: any; group: string }> = {
  booking_confirmed: {
    title: "Booking confirmed",
    subtitle: "When a new appointment is locked in.",
    icon: "checkmark-circle-outline",
    group: "Bookings",
  },
  booking_cancelled: {
    title: "Booking cancelled",
    subtitle: "If we cancel your appointment.",
    icon: "close-circle-outline",
    group: "Bookings",
  },
  booking_rescheduled: {
    title: "Booking rescheduled",
    subtitle: "When your appointment time changes.",
    icon: "swap-horizontal-outline",
    group: "Bookings",
  },
  appointment_reminder: {
    title: "Appointment reminder",
    subtitle: "A nudge before your cut.",
    icon: "alarm-outline",
    group: "Bookings",
  },
  barber_ready: {
    title: "Your barber is ready",
    subtitle: "Real-time chair-ready alerts.",
    icon: "cut-outline",
    group: "Live",
  },
  wallet_low: {
    title: "Wallet running low",
    subtitle: "Avoid friction at checkout.",
    icon: "wallet-outline",
    group: "Wallet",
  },
  wallet_reload: {
    title: "Wallet reloaded",
    subtitle: "Confirmation when you top up.",
    icon: "card-outline",
    group: "Wallet",
  },
  referral_reward: {
    title: "Referral reward",
    subtitle: "When a friend signs up and earns you credit.",
    icon: "gift-outline",
    group: "Rewards",
  },
  membership_updated: {
    title: "Membership changes",
    subtitle: "Tier upgrades and renewal updates.",
    icon: "ribbon-outline",
    group: "Membership",
  },
};

const GROUP_ORDER = ["Bookings", "Live", "Wallet", "Rewards", "Membership"];

export default function NotificationPreferences() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { status: pushStatus, register, supported } = usePushRegistration(false);

  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get("/push/preferences");
      setPrefs(res.data);
    } catch {
      Alert.alert("Couldn't load preferences", "Pull to refresh and try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const patch = async (next: Partial<Prefs>) => {
    if (!prefs) return;
    const optimistic = { ...prefs, ...next, events: { ...prefs.events, ...(next.events || {}) } };
    setPrefs(optimistic);
    setSaving(true);
    try {
      await api.patch("/push/preferences", next);
    } catch {
      Alert.alert("Save failed", "Your changes were rolled back.");
      load();
    } finally {
      setSaving(false);
    }
  };

  const togglePushMaster = async (value: boolean) => {
    if (value) {
      const s = await register();
      if (s !== "registered") {
        if (s === "denied") {
          Alert.alert(
            "Permission denied",
            "Enable notifications for The Barbershop Inc. in your system settings to receive pushes."
          );
        } else if (s === "unsupported") {
          // Still allow toggling preference; in-app notifications continue to work.
        }
      }
    }
    patch({ push_enabled: value });
  };

  const sendTest = async () => {
    setTesting(true);
    try {
      const res = await api.post("/push/test");
      Alert.alert("Test push sent", `Delivered to ${res.data.sent} device(s).`);
    } catch (e: any) {
      const msg = e?.response?.data?.detail || "Register a device first by enabling push.";
      Alert.alert("Couldn't send test", msg);
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.root, { justifyContent: "center", alignItems: "center" }]} testID="notifs-loading">
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }

  const groups: Record<string, string[]> = {};
  (prefs?.available_events || []).forEach((e) => {
    const g = EVENT_META[e]?.group || "Other";
    if (!groups[g]) groups[g] = [];
    groups[g].push(e);
  });

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: 80 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} />}
      testID="notif-prefs-screen"
    >
      {/* Header */}
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12} testID="prefs-back">
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notifications</Text>
        <View style={{ width: 26 }} />
      </View>

      <Text style={styles.subhead}>
        Choose how The Barbershop Inc. reaches you. In-app messages always stay in your inbox.
      </Text>

      {/* Master toggle card */}
      <View style={styles.cardMaster}>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>Push notifications</Text>
          <Text style={styles.cardSub}>
            {prefs?.push_enabled
              ? supported
                ? pushStatus === "registered"
                  ? "Device registered. You'll get live alerts."
                  : "Enabling will request your device permission."
                : "On (in-app only on web — install the app for push)."
              : "All push alerts paused. Inbox still works."}
          </Text>
        </View>
        <Switch
          value={!!prefs?.push_enabled}
          onValueChange={togglePushMaster}
          trackColor={{ false: "#333", true: colors.gold }}
          thumbColor={prefs?.push_enabled ? "#000" : "#888"}
          testID="push-master-switch"
        />
      </View>

      <TouchableOpacity style={styles.testBtn} onPress={sendTest} disabled={testing} testID="send-test-push">
        <Ionicons name="send-outline" size={16} color={colors.gold} />
        <Text style={styles.testBtnText}>{testing ? "Sending…" : "Send me a test push"}</Text>
      </TouchableOpacity>

      {/* Granular toggles */}
      {GROUP_ORDER.filter((g) => groups[g]?.length).map((g) => (
        <View key={g} style={{ marginTop: spacing.lg }}>
          <Text style={styles.section}>{g}</Text>
          <View style={styles.cardGroup}>
            {groups[g].map((evt, idx) => {
              const meta = EVENT_META[evt] || { title: evt, subtitle: "", icon: "notifications-outline" };
              const enabled = prefs?.events?.[evt] !== false;
              const isLast = idx === groups[g].length - 1;
              return (
                <View key={evt} style={[styles.row, !isLast && styles.rowDivider]}>
                  <View style={styles.iconWrap}>
                    <Ionicons name={meta.icon} size={16} color={colors.gold} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{meta.title}</Text>
                    <Text style={styles.rowSub}>{meta.subtitle}</Text>
                  </View>
                  <Switch
                    value={enabled}
                    onValueChange={(v) => patch({ events: { [evt]: v } as any })}
                    trackColor={{ false: "#333", true: colors.gold }}
                    thumbColor={enabled ? "#000" : "#888"}
                    disabled={!prefs?.push_enabled && false}
                    testID={`toggle-${evt}`}
                  />
                </View>
              );
            })}
          </View>
        </View>
      ))}

      {saving && (
        <View style={styles.savingPill}>
          <ActivityIndicator color={colors.gold} size="small" />
          <Text style={styles.savingText}>Saving…</Text>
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
  headerTitle: { color: colors.text, fontSize: 16, fontWeight: "600" },
  subhead: {
    color: colors.textSecondary,
    fontSize: 13,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.sm,
    lineHeight: 19,
  },
  cardMaster: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.bgElevated,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderGold,
    padding: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    gap: spacing.md,
  },
  cardTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  cardSub: { color: colors.textSecondary, fontSize: 12, marginTop: 4, lineHeight: 17 },
  testBtn: {
    flexDirection: "row",
    alignSelf: "flex-start",
    alignItems: "center",
    gap: 6,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderGold,
  },
  testBtnText: { color: colors.gold, fontSize: 12, fontWeight: "600", letterSpacing: 0.3 },
  section: {
    ...typography.overline,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
  },
  cardGroup: {
    backgroundColor: colors.bgElevated,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginHorizontal: spacing.lg,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
    gap: 12,
  },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(212,175,55,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { color: colors.text, fontSize: 14, fontWeight: "600" },
  rowSub: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
  savingPill: {
    flexDirection: "row",
    alignSelf: "center",
    alignItems: "center",
    gap: 8,
    marginTop: spacing.lg,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: radius.full,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  savingText: { color: colors.textSecondary, fontSize: 12 },
});
