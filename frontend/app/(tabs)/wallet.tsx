import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
  ActivityIndicator,
  Platform,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import * as WebBrowser from "expo-web-browser";
import { api } from "../../src/api";
import { useAuth } from "../../src/AuthContext";
import { colors, typography, spacing, radius, formatCents } from "../../src/theme";

type ReloadOption = { amount_cents: number; bonus_cents: number; label: string };
type Tx = {
  id: string;
  type: string;
  amount_cents: number;
  bonus_cents: number;
  status: string;
  description?: string;
  created_at: string;
};

export default function Wallet() {
  const insets = useSafeAreaInsets();
  const { user, refreshUser } = useAuth();
  const [options, setOptions] = useState<ReloadOption[]>([]);
  const [transactions, setTransactions] = useState<Tx[]>([]);
  const [loading, setLoading] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [pendingSession, setPendingSession] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get("/wallet");
      setOptions(res.data.reload_options);
      setTransactions(res.data.transactions);
      await refreshUser();
    } catch {}
  }, [refreshUser]);

  useFocusEffect(
    useCallback(() => {
      load();
      if (pendingSession) {
        verifyPending(pendingSession);
      }
    }, [load, pendingSession])
  );

  useEffect(() => {
    load();
  }, [load]);

  const verifyPending = async (sessionId: string) => {
    try {
      const res = await api.post("/wallet/topup/verify", { session_id: sessionId });
      if (res.data.status === "completed") {
        setPendingSession(null);
        Alert.alert("Top-up complete", "Your wallet has been credited.");
        await load();
      }
    } catch {}
  };

  const reload = async (option: ReloadOption) => {
    setLoading(option.amount_cents);
    try {
      // Try Stripe checkout first; on web/Expo Go where popup may be blocked, fallback to simulate.
      const res = await api.post("/wallet/topup", { amount_cents: option.amount_cents });
      const { checkout_url, session_id } = res.data;
      setPendingSession(session_id);
      const result = await WebBrowser.openBrowserAsync(checkout_url);
      // After browser closes, verify on focus
      if (result.type === "cancel" || result.type === "dismiss") {
        await verifyPending(session_id);
      }
    } catch (e: any) {
      Alert.alert("Top-up failed", e?.response?.data?.detail || "Try again");
    } finally {
      setLoading(null);
    }
  };

  const simulate = async (option: ReloadOption) => {
    setLoading(option.amount_cents);
    try {
      await api.post("/wallet/topup/simulate", { amount_cents: option.amount_cents });
      Alert.alert("Wallet topped up", `${option.label} credited (dev mode)`);
      await load();
    } catch (e: any) {
      Alert.alert("Failed", e?.response?.data?.detail || "Try again");
    } finally {
      setLoading(null);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const txLabel = (t: Tx) => {
    if (t.type === "topup" || t.type === "topup_pending") return "Wallet reload";
    if (t.type === "membership") return t.description || "Membership";
    if (t.type === "booking") return "Booking payment";
    return t.type;
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingBottom: 120, paddingTop: insets.top + spacing.md }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} />}
      testID="wallet-screen"
    >
      <Text style={styles.title}>Wallet</Text>

      {/* Hero card */}
      <LinearGradient
        colors={["#1a1a1a", "#0a0a0a"]}
        style={styles.heroCard}
      >
        <View style={styles.heroShine} />
        <Text style={styles.heroLabel}>BALANCE</Text>
        <Text style={styles.heroBalance} testID="wallet-balance">
          {formatCents(user?.wallet_balance_cents || 0)}
        </Text>
        <View style={styles.heroFooter}>
          <View>
            <Text style={styles.heroMeta}>{user?.loyalty_points || 0} pts</Text>
            <Text style={styles.heroMetaSub}>Loyalty</Text>
          </View>
          <View style={styles.heroBrand}>
            <Text style={styles.heroBrandText}>BBS — INC.</Text>
          </View>
        </View>
      </LinearGradient>

      {/* Reload */}
      <Text style={styles.sectionTitle}>Reload your wallet</Text>
      <Text style={styles.sectionSub}>Bigger reloads earn bigger bonuses.</Text>
      <View style={styles.reloadGrid}>
        {options.map((opt) => (
          <TouchableOpacity
            key={opt.amount_cents}
            style={[styles.reloadCard, opt.bonus_cents > 0 && styles.reloadCardGold]}
            activeOpacity={0.85}
            onPress={() => reload(opt)}
            disabled={loading !== null}
            testID={`reload-option-${opt.amount_cents}`}
          >
            {loading === opt.amount_cents ? (
              <ActivityIndicator color={colors.gold} />
            ) : (
              <>
                <Text style={styles.reloadAmount}>{formatCents(opt.amount_cents)}</Text>
                {opt.bonus_cents > 0 && (
                  <Text style={styles.reloadBonus}>+{formatCents(opt.bonus_cents)} bonus</Text>
                )}
                <Text style={styles.reloadLabel}>
                  Get {formatCents(opt.amount_cents + opt.bonus_cents)}
                </Text>
              </>
            )}
          </TouchableOpacity>
        ))}
      </View>

      <TouchableOpacity
        style={styles.devSimRow}
        onPress={() =>
          Alert.alert(
            "Demo reload",
            "Pick an amount to credit instantly (test mode without Stripe Checkout)",
            options.map((o) => ({ text: o.label, onPress: () => simulate(o) })).concat([{ text: "Cancel", style: "cancel" } as any])
          )
        }
        testID="demo-reload-btn"
      >
        <Ionicons name="flash-outline" size={16} color={colors.gold} />
        <Text style={styles.devSimText}>Demo reload (no card needed)</Text>
      </TouchableOpacity>

      {/* Transactions */}
      <Text style={styles.sectionTitle}>Recent activity</Text>
      {transactions.length === 0 ? (
        <View style={styles.emptyTx}>
          <Text style={styles.emptyTxText}>No transactions yet</Text>
        </View>
      ) : (
        <View style={styles.txList}>
          {transactions.slice(0, 15).map((t) => (
            <View key={t.id} style={styles.txRow} testID={`tx-${t.id}`}>
              <View style={styles.txIcon}>
                <Ionicons
                  name={
                    t.type === "membership"
                      ? "ribbon-outline"
                      : t.amount_cents > 0
                      ? "arrow-down"
                      : "arrow-up"
                  }
                  size={16}
                  color={colors.gold}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.txTitle}>{txLabel(t)}</Text>
                <Text style={styles.txDate}>
                  {new Date(t.created_at).toLocaleDateString()} ·{" "}
                  {t.status === "pending" ? "Pending" : "Completed"}
                </Text>
              </View>
              <Text
                style={[
                  styles.txAmount,
                  { color: t.amount_cents < 0 ? colors.error : colors.success },
                ]}
              >
                {t.amount_cents > 0 ? "+" : ""}
                {formatCents(t.amount_cents)}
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
  title: { ...typography.h1, marginHorizontal: spacing.lg },
  heroCard: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    borderRadius: radius.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderGold,
    overflow: "hidden",
    minHeight: 200,
  },
  heroShine: {
    position: "absolute",
    top: -40,
    right: -40,
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: "rgba(212,175,55,0.06)",
  },
  heroLabel: { ...typography.overline, color: colors.gold, fontSize: 11 },
  heroBalance: { ...typography.money, marginTop: spacing.sm },
  heroFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    marginTop: spacing.lg,
  },
  heroMeta: { color: colors.text, fontSize: 16, fontWeight: "700" },
  heroMetaSub: { color: colors.textSecondary, fontSize: 11, marginTop: 2 },
  heroBrand: {
    borderColor: colors.borderGold,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 4,
  },
  heroBrandText: { color: colors.gold, fontSize: 10, fontWeight: "700", letterSpacing: 1.5 },
  sectionTitle: { ...typography.h3, marginHorizontal: spacing.lg, marginTop: spacing.xl },
  sectionSub: {
    ...typography.small,
    marginHorizontal: spacing.lg,
    marginTop: 4,
    marginBottom: spacing.md,
  },
  reloadGrid: {
    paddingHorizontal: spacing.lg,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  reloadCard: {
    width: Platform.OS === "web" ? 180 : "47%",
    flexGrow: 1,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    minHeight: 100,
    justifyContent: "center",
  },
  reloadCardGold: { borderColor: colors.borderGold, backgroundColor: "rgba(212,175,55,0.04)" },
  reloadAmount: { color: colors.text, fontSize: 22, fontWeight: "700" },
  reloadBonus: { color: colors.gold, fontSize: 12, fontWeight: "600", marginTop: 4 },
  reloadLabel: { color: colors.textSecondary, fontSize: 12, marginTop: 6 },
  devSimRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: spacing.md,
    marginHorizontal: spacing.lg,
    paddingVertical: 10,
  },
  devSimText: { color: colors.gold, fontSize: 13, fontWeight: "600" },
  txList: { marginHorizontal: spacing.lg, marginTop: spacing.sm, gap: 8 },
  txRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.bgElevated,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  txIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(212,175,55,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  txTitle: { color: colors.text, fontSize: 14, fontWeight: "600" },
  txDate: { color: colors.textSecondary, fontSize: 11, marginTop: 2 },
  txAmount: { fontSize: 15, fontWeight: "700" },
  emptyTx: {
    marginHorizontal: spacing.lg,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.lg,
    alignItems: "center",
  },
  emptyTxText: { color: colors.textSecondary, fontSize: 13 },
});
