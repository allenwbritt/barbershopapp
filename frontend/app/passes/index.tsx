import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, ActivityIndicator } from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../src/api";
import { colors, typography, spacing, radius } from "../../src/theme";

type Pass = {
  id: string;
  type: "membership" | "loyalty";
  title: string;
  subtitle: string;
  accent: string;
  primary: { label: string; value: string };
  secondary: { label: string; value: string }[];
};

export default function PassesIndex() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<Pass[]>([]);
  const [providers, setProviders] = useState<{ apple: boolean; google: boolean }>({ apple: false, google: false });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get("/passes");
      setItems(res.data.items);
      setProviders(res.data.providers);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  if (loading) {
    return (
      <View style={[styles.root, { justifyContent: "center", alignItems: "center" }]} testID="passes-loading">
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: 100 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} />}
      testID="passes-screen"
    >
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My passes</Text>
        <View style={{ width: 26 }} />
      </View>

      <Text style={styles.subhead}>
        Your loyalty card lives with you. Membership card unlocks when you subscribe.
      </Text>

      <View style={{ paddingHorizontal: spacing.lg, gap: spacing.md, marginTop: spacing.lg }}>
        {items.map((p) => (
          <TouchableOpacity
            key={p.id}
            activeOpacity={0.85}
            onPress={() => router.push({ pathname: "/passes/[id]", params: { id: p.id } })}
            testID={`pass-card-${p.type}`}
            style={[styles.card, { borderColor: p.accent }]}
          >
            <View style={styles.cardHeaderRow}>
              <View style={[styles.dot, { backgroundColor: p.accent }]} />
              <Text style={styles.cardEyebrow}>{p.type === "membership" ? "MEMBERSHIP" : "LOYALTY & WALLET"}</Text>
            </View>
            <Text style={styles.cardTitle}>{p.title}</Text>
            <Text style={styles.cardSubtitle}>{p.subtitle}</Text>

            <View style={styles.cardPrimary}>
              <Text style={[styles.primaryLabel, { color: p.accent }]}>{p.primary.label}</Text>
              <Text style={styles.primaryValue}>{p.primary.value}</Text>
            </View>

            <View style={styles.cardSecondary}>
              {p.secondary.slice(0, 3).map((s) => (
                <View key={s.label} style={{ alignItems: "flex-start" }}>
                  <Text style={styles.secondaryLabel}>{s.label}</Text>
                  <Text style={styles.secondaryValue}>{s.value}</Text>
                </View>
              ))}
            </View>

            <View style={styles.cardFooter}>
              <Ionicons name="qr-code-outline" size={14} color={colors.textSecondary} />
              <Text style={styles.cardFooterText}>Tap to view & scan</Text>
            </View>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.providersRow}>
        <View style={[styles.providerChip, providers.apple && styles.providerChipOn]}>
          <Ionicons name="logo-apple" size={14} color={providers.apple ? colors.gold : colors.textTertiary} />
          <Text style={[styles.providerText, providers.apple && styles.providerTextOn]}>
            Apple Wallet · {providers.apple ? "live" : "coming"}
          </Text>
        </View>
        <View style={[styles.providerChip, providers.google && styles.providerChipOn]}>
          <Ionicons name="logo-google" size={14} color={providers.google ? colors.gold : colors.textTertiary} />
          <Text style={[styles.providerText, providers.google && styles.providerTextOn]}>
            Google Wallet · {providers.google ? "live" : "coming"}
          </Text>
        </View>
      </View>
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
  card: {
    backgroundColor: colors.bgElevated,
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
  cardHeaderRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  cardEyebrow: { color: colors.textSecondary, fontSize: 10, letterSpacing: 1.5, fontWeight: "700" },
  cardTitle: { color: colors.text, fontSize: 20, fontWeight: "700", marginTop: 6, letterSpacing: -0.4 },
  cardSubtitle: { color: colors.textSecondary, fontSize: 13, marginTop: 4 },
  cardPrimary: { marginTop: spacing.md },
  primaryLabel: { fontSize: 10, letterSpacing: 1.5, fontWeight: "700" },
  primaryValue: { color: colors.text, fontSize: 32, fontWeight: "700", letterSpacing: -0.8, marginTop: 2 },
  cardSecondary: { flexDirection: "row", justifyContent: "space-between", marginTop: spacing.md, gap: 12 },
  secondaryLabel: { color: colors.textTertiary, fontSize: 10, letterSpacing: 1, fontWeight: "700" },
  secondaryValue: { color: colors.text, fontSize: 13, fontWeight: "600", marginTop: 2 },
  cardFooter: {
    marginTop: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  cardFooterText: { color: colors.textSecondary, fontSize: 12 },
  providersRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.lg,
  },
  providerChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
  },
  providerChipOn: { borderColor: colors.borderGold },
  providerText: { color: colors.textTertiary, fontSize: 12, fontWeight: "500" },
  providerTextOn: { color: colors.gold },
});
