import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  RefreshControl,
  Share,
  Platform,
  Alert,
  ActivityIndicator,
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { api } from "../src/api";
import { useAuth } from "../src/AuthContext";
import { colors, spacing, radius, typography, formatCents } from "../src/theme";

type Mine = {
  code: string;
  reward_cents_per_referral: number;
  redeemed_code: string | null;
  referred_users: number;
  total_earned_cents: number;
  recent: any[];
};

export default function Refer() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { refreshUser } = useAuth();
  const [data, setData] = useState<Mine | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [redeem, setRedeem] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.get("/referrals/me");
      setData(r.data);
    } catch {}
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const share = async () => {
    if (!data?.code) return;
    const msg = `Use my code ${data.code} to get $${(data.reward_cents_per_referral / 100).toFixed(0)} off at The Barbershop Inc.`;
    if (Platform.OS === "web") {
      try {
        await navigator.clipboard?.writeText(msg);
        Alert.alert("Copied", "Referral message copied to clipboard.");
      } catch {}
    } else {
      await Share.share({ message: msg });
    }
  };

  const submitRedeem = async () => {
    if (!redeem.trim()) return;
    setBusy(true);
    try {
      const res = await api.post("/referrals/redeem", { code: redeem.trim().toUpperCase() });
      Alert.alert("Credit applied", `+$${(res.data.credited_cents / 100).toFixed(2)} to your wallet.`);
      setRedeem("");
      await Promise.all([load(), refreshUser()]);
    } catch (e: any) {
      Alert.alert("Couldn't redeem", e?.response?.data?.detail || "Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: 80 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} />}
      testID="refer-screen"
    >
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Refer a friend</Text>
        <View style={{ width: 26 }} />
      </View>

      {!data ? (
        <View style={{ marginTop: 60, alignItems: "center" }}>
          <ActivityIndicator color={colors.gold} />
        </View>
      ) : (
        <>
          {/* Hero — your code */}
          <LinearGradient
            colors={["#1c1c1c", "#0a0a0a"]}
            style={styles.hero}
          >
            <Text style={styles.eyebrow}>YOUR CODE</Text>
            <Text style={styles.code} testID="refer-code">{data.code}</Text>
            <Text style={styles.heroBody}>
              Share with a friend. They get ${(data.reward_cents_per_referral / 100).toFixed(0)} off
              their first visit. You earn ${(data.reward_cents_per_referral / 100).toFixed(0)} in
              wallet credit on signup.
            </Text>
            <TouchableOpacity style={styles.shareBtn} onPress={share} testID="refer-share">
              <Ionicons name="share-outline" size={18} color="#000" />
              <Text style={styles.shareLabel}>{Platform.OS === "web" ? "Copy invite" : "Share invite"}</Text>
            </TouchableOpacity>
          </LinearGradient>

          {/* Stats */}
          <View style={styles.statsRow}>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>{data.referred_users}</Text>
              <Text style={styles.statLabel}>Friends joined</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={[styles.statValue, { color: colors.gold }]}>
                {formatCents(data.total_earned_cents)}
              </Text>
              <Text style={styles.statLabel}>Earned</Text>
            </View>
          </View>

          {/* Redeem someone else's code */}
          {!data.redeemed_code && (
            <View style={styles.redeemCard}>
              <Text style={styles.redeemHead}>Have a friend's code?</Text>
              <View style={styles.redeemRow}>
                <TextInput
                  value={redeem}
                  onChangeText={setRedeem}
                  placeholder="ENTER CODE"
                  placeholderTextColor={colors.textTertiary}
                  autoCapitalize="characters"
                  style={styles.input}
                  testID="refer-input"
                />
                <TouchableOpacity
                  style={[styles.redeemBtn, !redeem.trim() && { opacity: 0.4 }]}
                  onPress={submitRedeem}
                  disabled={busy || !redeem.trim()}
                  testID="refer-redeem"
                >
                  <Text style={styles.redeemBtnText}>{busy ? "…" : "Redeem"}</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {data.redeemed_code && (
            <View style={styles.redeemDoneCard}>
              <Ionicons name="checkmark-circle" size={18} color={colors.gold} />
              <Text style={styles.redeemDoneText}>
                You already redeemed code <Text style={{ color: colors.gold }}>{data.redeemed_code}</Text>.
              </Text>
            </View>
          )}

          {/* History */}
          <Text style={styles.section}>Recent referrals</Text>
          {data.recent.length === 0 ? (
            <Text style={styles.empty}>Nothing yet — share your code to get started.</Text>
          ) : (
            <View style={{ paddingHorizontal: spacing.lg, gap: 8 }}>
              {data.recent.map((r) => (
                <View key={r.id} style={styles.historyRow}>
                  <Ionicons name="gift-outline" size={16} color={colors.gold} />
                  <Text style={styles.historyText}>
                    {r.referrer_id === r.referee_id ? "You" : "Friend signed up"} via{" "}
                    <Text style={{ color: colors.gold }}>{r.code}</Text>
                  </Text>
                  <Text style={styles.historyAmount}>+{formatCents(r.amount_cents)}</Text>
                </View>
              ))}
            </View>
          )}
        </>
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
  hero: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.borderGold,
  },
  eyebrow: { ...typography.overline },
  code: {
    color: colors.gold,
    fontSize: 44,
    fontWeight: "800",
    letterSpacing: 4,
    marginTop: 6,
    marginBottom: spacing.md,
  },
  heroBody: { color: colors.textSecondary, fontSize: 13, lineHeight: 19, marginBottom: spacing.md },
  shareBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.gold,
    paddingVertical: 12,
    borderRadius: radius.md,
  },
  shareLabel: { color: "#000", fontWeight: "700", fontSize: 14, letterSpacing: 0.3 },
  statsRow: {
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.lg,
  },
  statCard: {
    flex: 1,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
  },
  statValue: { color: colors.text, fontSize: 24, fontWeight: "700" },
  statLabel: { color: colors.textSecondary, fontSize: 11, marginTop: 4, letterSpacing: 0.5, textTransform: "uppercase" },
  redeemCard: {
    backgroundColor: colors.bgElevated,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    padding: spacing.md,
  },
  redeemHead: { color: colors.text, fontSize: 14, fontWeight: "700" },
  redeemRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  input: {
    flex: 1,
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: 3,
    backgroundColor: colors.bgFloating,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  redeemBtn: {
    paddingHorizontal: 18,
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: colors.gold,
  },
  redeemBtnText: { color: "#000", fontWeight: "800", letterSpacing: 0.4 },
  redeemDoneCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.bgElevated,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderGold,
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    padding: spacing.md,
  },
  redeemDoneText: { color: colors.textSecondary, fontSize: 13, flex: 1 },
  section: { ...typography.overline, marginHorizontal: spacing.lg, marginTop: spacing.xl, marginBottom: spacing.sm },
  empty: { color: colors.textTertiary, fontSize: 13, marginHorizontal: spacing.lg },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.bgElevated,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  historyText: { color: colors.text, fontSize: 13, flex: 1 },
  historyAmount: { color: colors.gold, fontSize: 13, fontWeight: "700" },
});
