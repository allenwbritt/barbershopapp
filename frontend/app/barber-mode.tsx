import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Image, RefreshControl } from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { api } from "../src/api";
import { colors, typography, spacing, radius, formatCents } from "../src/theme";

type Appt = {
  id: string;
  service_name: string;
  slot: string;
  duration_min: number;
  status: string;
  price_cents: number;
};

export default function BarberMode() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<{ barber: any; appointments: Appt[]; earnings_today_cents: number; queue: any[] } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get("/barber/dashboard");
      setData(res.data);
    } catch {}
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  if (!data?.barber) {
    return (
      <View style={[styles.root, { paddingTop: insets.top + 40, paddingHorizontal: spacing.lg }]}>
        <Text style={styles.title}>Barber dashboard</Text>
        <Text style={[typography.body, { color: colors.textSecondary }]}>No barber data yet.</Text>
      </View>
    );
  }

  const upcoming = data.appointments.filter((a) => a.status === "confirmed");
  const inService = data.appointments.find((a) => a.status === "checked_in");

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: 60 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} />}
      testID="barber-mode-screen"
    >
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Barber dashboard</Text>
        <View style={{ width: 26 }} />
      </View>

      {/* Identity */}
      <View style={styles.idCard}>
        <Image source={{ uri: data.barber.avatar_url }} style={styles.idAvatar} />
        <View style={{ flex: 1 }}>
          <Text style={styles.idName}>{data.barber.name}</Text>
          <Text style={styles.idTitle}>{data.barber.title}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 }}>
            <Ionicons name="star" size={11} color={colors.gold} />
            <Text style={{ color: colors.gold, fontWeight: "600", fontSize: 12 }}>
              {data.barber.rating} · {data.barber.years_exp} yrs
            </Text>
          </View>
        </View>
        <View style={styles.statusPill}>
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor:
                  data.barber.status === "available" ? colors.success : colors.warning,
              },
            ]}
          />
          <Text style={styles.statusPillText}>{data.barber.status.replace("_", " ")}</Text>
        </View>
      </View>

      {/* Earnings + stats */}
      <View style={{ paddingHorizontal: spacing.lg, marginTop: spacing.lg }}>
        <LinearGradient colors={["#1a1a1a", "#0a0a0a"]} style={styles.earnCard}>
          <Text style={styles.earnLabel}>EARNINGS TODAY</Text>
          <Text style={styles.earnValue}>{formatCents(data.earnings_today_cents)}</Text>
          <View style={styles.earnSplit}>
            <View>
              <Text style={styles.earnSmall}>{upcoming.length}</Text>
              <Text style={styles.earnSmallLabel}>Upcoming</Text>
            </View>
            <View>
              <Text style={styles.earnSmall}>{data.queue?.length || 0}</Text>
              <Text style={styles.earnSmallLabel}>Walk-ins</Text>
            </View>
            <View>
              <Text style={styles.earnSmall}>{inService ? "1" : "0"}</Text>
              <Text style={styles.earnSmallLabel}>In service</Text>
            </View>
          </View>
        </LinearGradient>
      </View>

      {/* Walk-in queue */}
      <Text style={styles.section}>Walk-in queue</Text>
      {data.queue?.length ? (
        <View style={{ paddingHorizontal: spacing.lg, gap: 8 }}>
          {data.queue.map((q: any, idx: number) => (
            <View key={idx} style={styles.queueRow}>
              <View style={styles.queueAvatar}>
                <Text style={styles.queueInitials}>{q.name?.[0] || "?"}</Text>
              </View>
              <Text style={{ flex: 1, color: colors.text, fontWeight: "600" }}>{q.name}</Text>
              <Text style={{ color: colors.gold, fontWeight: "700" }}>~{q.wait_min}m</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.emptyText}>Queue is clear.</Text>
      )}

      {/* Today's schedule */}
      <Text style={styles.section}>Today's schedule</Text>
      {data.appointments.length === 0 ? (
        <Text style={styles.emptyText}>No appointments yet.</Text>
      ) : (
        <View style={{ paddingHorizontal: spacing.lg, gap: 8 }}>
          {data.appointments.slice(0, 10).map((a) => (
            <View key={a.id} style={styles.scheduleRow}>
              <View style={styles.timePill}>
                <Text style={styles.timePillText}>
                  {new Date(a.slot).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: "600", fontSize: 14 }}>
                  {a.service_name}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                  {a.duration_min} min · {formatCents(a.price_cents)}
                </Text>
              </View>
              <Text
                style={[
                  styles.statusTag,
                  {
                    color:
                      a.status === "confirmed"
                        ? colors.gold
                        : a.status === "checked_in"
                        ? colors.success
                        : colors.textSecondary,
                  },
                ]}
              >
                {a.status.replace("_", " ")}
              </Text>
            </View>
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
  title: { ...typography.h1 },
  idCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
  },
  idAvatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.bgFloating },
  idName: { color: colors.text, fontSize: 17, fontWeight: "700" },
  idTitle: { color: colors.textSecondary, fontSize: 13, marginTop: 2 },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
    backgroundColor: colors.bgFloating,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusPillText: { color: colors.text, fontSize: 11, fontWeight: "700", textTransform: "uppercase" },
  earnCard: {
    borderRadius: radius.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderGold,
  },
  earnLabel: { ...typography.overline, color: colors.gold },
  earnValue: { ...typography.money, fontSize: 44, marginTop: 6 },
  earnSplit: { flexDirection: "row", justifyContent: "space-between", marginTop: spacing.md, gap: 12 },
  earnSmall: { color: colors.text, fontSize: 18, fontWeight: "700" },
  earnSmallLabel: { color: colors.textSecondary, fontSize: 11, marginTop: 2 },
  section: { ...typography.overline, marginHorizontal: spacing.lg, marginTop: spacing.xl, marginBottom: spacing.sm },
  emptyText: { color: colors.textSecondary, fontSize: 13, marginHorizontal: spacing.lg },
  queueRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  queueAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.bgFloating,
    alignItems: "center",
    justifyContent: "center",
  },
  queueInitials: { color: colors.gold, fontWeight: "700" },
  scheduleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  timePill: {
    backgroundColor: "rgba(212,175,55,0.1)",
    borderColor: colors.borderGold,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  timePillText: { color: colors.gold, fontSize: 12, fontWeight: "700" },
  statusTag: { fontSize: 10, fontWeight: "700", letterSpacing: 0.5, textTransform: "uppercase" },
});
