import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl } from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../src/api";
import { colors, typography, spacing, radius } from "../src/theme";

type Notif = { id: string; title: string; body: string; type: string; read: boolean; created_at: string };

const ICONS: Record<string, any> = {
  welcome: "sparkles-outline",
  wallet: "wallet-outline",
  booking: "calendar-outline",
  checkin: "qr-code-outline",
  membership: "ribbon-outline",
};

export default function Notifications() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<Notif[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get("/notifications");
      setItems(res.data);
    } catch {}
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const markRead = async (id: string) => {
    setItems((p) => p.map((n) => (n.id === id ? { ...n, read: true } : n)));
    try { await api.post(`/notifications/${id}/read`); } catch {}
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
        <Text style={styles.headerTitle}>Notifications</Text>
        <TouchableOpacity onPress={() => router.push("/notification-preferences")} hitSlop={12} testID="open-notif-prefs">
          <Ionicons name="settings-outline" size={22} color={colors.text} />
        </TouchableOpacity>
      </View>

      {items.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="notifications-off-outline" size={32} color={colors.textTertiary} />
          <Text style={styles.emptyText}>You're all caught up.</Text>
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
                <Ionicons name={ICONS[n.type] || "notifications-outline"} size={18} color={colors.gold} />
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
  headerTitle: { color: colors.text, fontSize: 16, fontWeight: "600" },
  empty: { alignItems: "center", marginTop: 100, gap: 12 },
  emptyText: { color: colors.textSecondary, fontSize: 14 },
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
