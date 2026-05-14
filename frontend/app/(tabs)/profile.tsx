import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { useFocusEffect } from "expo-router";
import { api } from "../../src/api";
import { useAuth } from "../../src/AuthContext";
import { colors, typography, spacing, radius, formatCents } from "../../src/theme";

type Booking = {
  id: string;
  barber_name: string;
  service_name: string;
  price_cents: number;
  slot: string;
  status: string;
};

export default function Profile() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, signOut, refreshUser } = useAuth();
  const [history, setHistory] = useState<Booking[]>([]);

  const load = useCallback(async () => {
    try {
      const res = await api.get("/bookings");
      setHistory(res.data);
      await refreshUser();
    } catch {}
  }, [refreshUser]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const copyReferral = async () => {
    if (user?.referral_code) {
      await Clipboard.setStringAsync(user.referral_code);
      Alert.alert("Copied", `Referral code ${user.referral_code} copied`);
    }
  };

  const initials = (user?.name || "U")
    .split(" ")
    .map((s) => s[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingBottom: 120, paddingTop: insets.top + spacing.md }}
      testID="profile-screen"
    >
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.title}>Profile</Text>
        </View>
        <TouchableOpacity onPress={signOut} testID="sign-out-btn" hitSlop={12}>
          <Ionicons name="log-out-outline" size={22} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* Identity */}
      <View style={styles.identity}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials}</Text>
        </View>
        <Text style={styles.name}>{user?.name}</Text>
        <Text style={styles.email}>{user?.email}</Text>
        {user?.membership_tier && (
          <View style={styles.tierBadge}>
            <Ionicons name="ribbon" size={12} color="#000" />
            <Text style={styles.tierText}>{user.membership_tier}</Text>
          </View>
        )}
      </View>

      {/* Stats */}
      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{user?.visits ?? 0}</Text>
          <Text style={styles.statLabel}>Visits</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{user?.loyalty_points ?? 0}</Text>
          <Text style={styles.statLabel}>Points</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{formatCents(user?.wallet_balance_cents || 0)}</Text>
          <Text style={styles.statLabel}>Wallet</Text>
        </View>
      </View>

      {/* Quick links */}
      <View style={styles.menuList}>
        <MenuItem icon="ribbon-outline" label="Memberships" onPress={() => router.push("/memberships")} testID="menu-memberships" />
        <MenuItem icon="card-outline" label="My passes" onPress={() => router.push("/passes")} testID="menu-passes" />
        <MenuItem icon="gift-outline" label="Refer a friend" onPress={() => router.push("/refer")} testID="menu-refer" />
        <MenuItem icon="notifications-outline" label="Notifications" onPress={() => router.push("/notifications")} testID="menu-notifications" />
        <MenuItem icon="options-outline" label="Notification settings" onPress={() => router.push("/notification-preferences")} testID="menu-notif-prefs" />
        <MenuItem icon="briefcase-outline" label="Barber dashboard" onPress={() => router.push("/barber-mode")} testID="menu-barber" />
        <MenuItem
          icon="share-outline"
          label={`Referral code · ${user?.referral_code || ""}`}
          onPress={copyReferral}
          testID="menu-referral"
        />
      </View>

      {/* History */}
      <Text style={styles.section}>Haircut history</Text>
      {history.length === 0 ? (
        <Text style={styles.emptyText}>No appointments yet. Book your first cut.</Text>
      ) : (
        <View style={{ marginHorizontal: spacing.lg, gap: 8 }}>
          {history.slice(0, 10).map((b) => (
            <TouchableOpacity
              key={b.id}
              style={styles.historyRow}
              onPress={() => router.push({ pathname: "/appointment/[id]", params: { id: b.id } })}
              testID={`history-${b.id}`}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.historyTitle}>{b.service_name}</Text>
                <Text style={styles.historySub}>
                  {b.barber_name} · {new Date(b.slot).toLocaleDateString()}
                </Text>
              </View>
              <Text
                style={[
                  styles.statusTag,
                  {
                    color:
                      b.status === "confirmed"
                        ? colors.gold
                        : b.status === "checked_in"
                        ? colors.success
                        : b.status === "cancelled"
                        ? colors.error
                        : colors.textSecondary,
                  },
                ]}
              >
                {b.status.replace("_", " ")}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

function MenuItem({
  icon,
  label,
  onPress,
  testID,
}: {
  icon: any;
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <TouchableOpacity style={styles.menuItem} onPress={onPress} activeOpacity={0.7} testID={testID}>
      <Ionicons name={icon} size={20} color={colors.gold} />
      <Text style={styles.menuLabel}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
  },
  title: { ...typography.h1 },
  identity: {
    alignItems: "center",
    marginTop: spacing.lg,
    paddingHorizontal: spacing.lg,
  },
  avatar: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.borderGold,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: colors.gold, fontSize: 28, fontWeight: "700", letterSpacing: -0.5 },
  name: { ...typography.h3, marginTop: spacing.md },
  email: { ...typography.small, marginTop: 4 },
  tierBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.gold,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
    marginTop: spacing.md,
  },
  tierText: { color: "#000", fontSize: 11, fontWeight: "700", letterSpacing: 0.5 },
  statsRow: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.lg,
  },
  statCard: {
    flex: 1,
    backgroundColor: colors.bgElevated,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    alignItems: "center",
  },
  statValue: { color: colors.text, fontSize: 18, fontWeight: "700" },
  statLabel: { color: colors.textSecondary, fontSize: 11, marginTop: 4 },
  menuList: {
    marginTop: spacing.lg,
    marginHorizontal: spacing.lg,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    overflow: "hidden",
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  menuLabel: { flex: 1, color: colors.text, fontSize: 14, fontWeight: "500" },
  section: { ...typography.overline, marginHorizontal: spacing.lg, marginTop: spacing.xl, marginBottom: spacing.sm },
  emptyText: { color: colors.textSecondary, fontSize: 13, marginHorizontal: spacing.lg },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  historyTitle: { color: colors.text, fontSize: 14, fontWeight: "600" },
  historySub: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
  statusTag: { fontSize: 11, fontWeight: "700", letterSpacing: 0.5, textTransform: "uppercase" },
});
