import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Image,
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { api } from "../../src/api";
import { useAuth } from "../../src/AuthContext";
import { useNotifications } from "../../src/NotificationsContext";
import { colors, typography, spacing, radius, formatCents } from "../../src/theme";
import BarberRadar from "../../src/BarberRadar";

type Booking = {
  id: string;
  barber_name: string;
  service_name: string;
  slot: string;
  status: string;
};

export default function Home() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, refreshUser } = useAuth();
  const { unread, refresh: refreshNotifs } = useNotifications();
  const [barbers, setBarbers] = useState<any[]>([]);
  const [nextBooking, setNextBooking] = useState<Booking | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [b, bk] = await Promise.all([
        api.get("/barbers"),
        api.get("/bookings"),
      ]);
      setBarbers(b.data);
      const upcoming = (bk.data as Booking[])
        .filter((x) => x.status === "confirmed" || x.status === "checked_in")
        .sort((a, c) => new Date(a.slot).getTime() - new Date(c.slot).getTime());
      setNextBooking(upcoming[0] || null);
      await refreshUser();
      await refreshNotifs();
    } catch (e) {
      // ignore
    }
  }, [refreshUser, refreshNotifs]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const formatTime = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      weekday: "short",
      hour: "numeric",
      minute: "2-digit",
    });
  };

  const greet = () => {
    const h = new Date().getHours();
    if (h < 12) return "Good morning";
    if (h < 18) return "Good afternoon";
    return "Good evening";
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingBottom: 120 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} />}
      testID="home-screen"
    >
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <View>
          <Text style={styles.overline}>The Barbershop Inc.</Text>
          <Text style={styles.greet}>
            {greet()}, <Text style={{ color: colors.gold }}>{user?.name?.split(" ")[0] || "Sir"}</Text>
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => router.push("/notifications")}
          style={styles.bellWrap}
          testID="open-notifications-btn"
        >
          <Ionicons name="notifications-outline" size={22} color={colors.text} />
          {unread > 0 && (
            <View style={styles.badge} testID="bell-badge">
              <Text style={styles.badgeText}>{unread > 9 ? "9+" : unread}</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {/* Wallet + Membership glance */}
      <View style={styles.glanceRow}>
        <TouchableOpacity
          style={styles.glanceCard}
          activeOpacity={0.85}
          onPress={() => router.push("/(tabs)/wallet")}
          testID="wallet-glance"
        >
          <Text style={styles.glanceLabel}>WALLET</Text>
          <Text style={styles.glanceValue}>{formatCents(user?.wallet_balance_cents || 0)}</Text>
          <Text style={styles.glanceHint}>Tap to reload</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.glanceCard}
          activeOpacity={0.85}
          onPress={() => router.push("/memberships")}
          testID="membership-glance"
        >
          <Text style={styles.glanceLabel}>MEMBERSHIP</Text>
          <Text style={[styles.glanceValue, { fontSize: 22 }]}>
            {user?.membership_tier || "—"}
          </Text>
          <Text style={styles.glanceHint}>
            {user?.membership_tier ? "Active" : "Choose a tier"}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Next appointment */}
      {nextBooking ? (
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => router.push({ pathname: "/appointment/[id]", params: { id: nextBooking.id } })}
          testID="next-appointment-card"
        >
          <LinearGradient
            colors={["#1a1a1a", "#0a0a0a"]}
            style={styles.apptCard}
          >
            <View style={styles.apptLeft}>
              <Text style={styles.overline}>NEXT APPOINTMENT</Text>
              <Text style={styles.apptService}>{nextBooking.service_name}</Text>
              <Text style={styles.apptBarber}>with {nextBooking.barber_name}</Text>
              <Text style={styles.apptTime}>{formatTime(nextBooking.slot)}</Text>
            </View>
            <View style={styles.apptRight}>
              <View style={styles.qrBadge}>
                <Ionicons name="qr-code" size={22} color={colors.gold} />
              </View>
              <Text style={styles.checkInLabel}>Check-in</Text>
            </View>
          </LinearGradient>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity
          style={styles.emptyAppt}
          activeOpacity={0.9}
          onPress={() => router.push("/(tabs)/book")}
          testID="book-now-cta"
        >
          <Ionicons name="add-circle-outline" size={22} color={colors.gold} />
          <Text style={styles.emptyApptText}>Book your next cut</Text>
          <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
        </TouchableOpacity>
      )}

      {/* Radar */}
      <View style={styles.sectionHead}>
        <View>
          <Text style={styles.overline}>BARBER AVAILABILITY</Text>
          <Text style={styles.sectionTitle}>Live radar</Text>
        </View>
        <TouchableOpacity onPress={() => router.push("/(tabs)/book")}>
          <Text style={styles.linkText}>Book →</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.radarWrap}>
        <BarberRadar barbers={barbers} />
      </View>

      {/* Quick actions */}
      <View style={styles.quickRow}>
        <TouchableOpacity style={styles.quickCard} onPress={() => router.push("/(tabs)/book")} testID="quick-book">
          <Ionicons name="cut-outline" size={22} color={colors.gold} />
          <Text style={styles.quickText}>Book cut</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.quickCard} onPress={() => router.push("/(tabs)/wallet")} testID="quick-reload">
          <Ionicons name="card-outline" size={22} color={colors.gold} />
          <Text style={styles.quickText}>Reload</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.quickCard} onPress={() => router.push("/memberships")} testID="quick-membership">
          <Ionicons name="ribbon-outline" size={22} color={colors.gold} />
          <Text style={styles.quickText}>Tiers</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.quickCard} onPress={() => router.push("/barber-mode")} testID="quick-barber">
          <Ionicons name="briefcase-outline" size={22} color={colors.gold} />
          <Text style={styles.quickText}>Barber</Text>
        </TouchableOpacity>
      </View>

      {/* Barbers list preview */}
      <Text style={[styles.sectionTitle, { marginHorizontal: spacing.lg, marginTop: spacing.lg }]}>
        Your team
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: spacing.md }}>
        <View style={{ flexDirection: "row", paddingHorizontal: spacing.lg, gap: 12 }}>
          {barbers.map((b) => (
            <View key={b.id} style={styles.barberCard} testID={`barber-card-${b.id}`}>
              <Image source={{ uri: b.avatar_url }} style={styles.barberAvatar} />
              <Text style={styles.barberName}>{b.name}</Text>
              <Text style={styles.barberTitle}>{b.title}</Text>
              <View style={styles.ratingRow}>
                <Ionicons name="star" size={11} color={colors.gold} />
                <Text style={styles.ratingText}>{b.rating}</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
  },
  overline: { ...typography.overline, color: colors.gold },
  greet: { ...typography.h2, marginTop: 6 },
  bellWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    backgroundColor: colors.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    color: "#000",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  glanceRow: { flexDirection: "row", paddingHorizontal: spacing.lg, gap: 12, marginTop: spacing.sm },
  glanceCard: {
    flex: 1,
    backgroundColor: colors.bgElevated,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  glanceLabel: { ...typography.overline, marginBottom: 6 },
  glanceValue: { color: colors.text, fontSize: 26, fontWeight: "700", letterSpacing: -0.8 },
  glanceHint: { ...typography.small, marginTop: 4 },
  apptCard: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderGold,
    flexDirection: "row",
    alignItems: "center",
  },
  apptLeft: { flex: 1 },
  apptService: { color: colors.text, fontSize: 20, fontWeight: "700", marginTop: 6 },
  apptBarber: { color: colors.textSecondary, fontSize: 14, marginTop: 2 },
  apptTime: { color: colors.gold, fontSize: 13, fontWeight: "600", marginTop: 8 },
  apptRight: { alignItems: "center" },
  qrBadge: {
    width: 50,
    height: 50,
    borderRadius: radius.md,
    backgroundColor: "rgba(212,175,55,0.1)",
    borderWidth: 1,
    borderColor: colors.borderGold,
    alignItems: "center",
    justifyContent: "center",
  },
  checkInLabel: { color: colors.gold, fontSize: 10, fontWeight: "700", marginTop: 6, letterSpacing: 1 },
  emptyAppt: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  emptyApptText: { flex: 1, color: colors.text, fontSize: 15, fontWeight: "600" },
  sectionHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    paddingHorizontal: spacing.lg,
    marginTop: spacing.xl,
  },
  sectionTitle: { ...typography.h3, marginTop: 4 },
  linkText: { color: colors.gold, fontWeight: "600", fontSize: 14 },
  radarWrap: { marginTop: spacing.md, alignItems: "center" },
  quickRow: {
    flexDirection: "row",
    paddingHorizontal: spacing.lg,
    gap: 10,
    marginTop: spacing.xl,
  },
  quickCard: {
    flex: 1,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: "center",
    gap: 6,
  },
  quickText: { color: colors.text, fontSize: 11, fontWeight: "600" },
  barberCard: {
    width: 140,
    backgroundColor: colors.bgElevated,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  barberAvatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.bgFloating,
    marginBottom: spacing.sm,
  },
  barberName: { color: colors.text, fontSize: 14, fontWeight: "700" },
  barberTitle: { color: colors.textSecondary, fontSize: 11, marginTop: 2 },
  ratingRow: { flexDirection: "row", alignItems: "center", marginTop: 8, gap: 4 },
  ratingText: { color: colors.gold, fontSize: 12, fontWeight: "600" },
});
