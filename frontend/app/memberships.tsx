import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { api } from "../src/api";
import { useAuth } from "../src/AuthContext";
import { colors, typography, spacing, radius, formatCents } from "../src/theme";

type Plan = { tier: string; monthly_cents: number; perks: string[]; accent: string };

export default function Memberships() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, refreshUser } = useAuth();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    api.get("/memberships").then((r) => setPlans(r.data)).catch(() => {});
  }, []);

  const subscribe = async (tier: string) => {
    setBusy(tier);
    try {
      await api.post("/memberships/subscribe", { tier });
      await refreshUser();
      Alert.alert(`Welcome, ${tier} member`, "Your membership is now active.");
    } catch (e: any) {
      if (e?.response?.status === 402) {
        Alert.alert("Insufficient wallet", "Top up your wallet to subscribe.", [
          { text: "Cancel" },
          { text: "Go to Wallet", onPress: () => router.push("/(tabs)/wallet") },
        ]);
      } else {
        Alert.alert("Error", e?.response?.data?.detail || "Try again");
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingBottom: 80, paddingTop: insets.top + spacing.md }}
      testID="memberships-screen"
    >
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Memberships</Text>
        <View style={{ width: 26 }} />
      </View>

      <Text style={styles.headline}>Choose your tier.</Text>
      <Text style={styles.sub}>
        Memberships unlock priority booking, premium perks, and lifetime status.
      </Text>

      <View style={{ marginTop: spacing.lg, paddingHorizontal: spacing.lg, gap: 14 }}>
        {plans.map((p) => {
          const isCurrent = user?.membership_tier === p.tier;
          const isGold = p.tier === "Executive";
          const isBlackTie = p.tier === "Black Tie";
          const isFounders = p.tier === "Founders Club";
          return (
            <View key={p.tier} style={styles.tierCard}>
              {isGold || isBlackTie || isFounders ? (
                <LinearGradient
                  colors={
                    isFounders
                      ? ["#B38728", "#FCF6BA", "#BF953F"]
                      : isBlackTie
                      ? ["#1A1A1A", "#0A0A0A"]
                      : ["#BF953F", "#FCF6BA", "#B38728"]
                  }
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFillObject}
                />
              ) : null}
              <View style={styles.tierContent}>
                <Text
                  style={[
                    styles.tierName,
                    {
                      color:
                        isGold || isFounders
                          ? "#000"
                          : isBlackTie
                          ? colors.gold
                          : colors.text,
                    },
                  ]}
                >
                  {p.tier}
                </Text>
                <Text
                  style={[
                    styles.tierPrice,
                    { color: isGold || isFounders ? "#000" : colors.text },
                  ]}
                >
                  {formatCents(p.monthly_cents)}
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: "500",
                      color: isGold || isFounders ? "rgba(0,0,0,0.6)" : colors.textSecondary,
                    }}
                  >
                    {" "}
                    / month
                  </Text>
                </Text>
                {p.perks.map((perk) => (
                  <View key={perk} style={styles.perkRow}>
                    <Ionicons
                      name="checkmark"
                      size={14}
                      color={isGold || isFounders ? "#000" : colors.gold}
                    />
                    <Text
                      style={[
                        styles.perkText,
                        { color: isGold || isFounders ? "#000" : colors.text },
                      ]}
                    >
                      {perk}
                    </Text>
                  </View>
                ))}
                <TouchableOpacity
                  style={[
                    styles.tierBtn,
                    {
                      backgroundColor:
                        isGold || isFounders ? "#000" : colors.gold,
                    },
                    isCurrent && { opacity: 0.5 },
                  ]}
                  onPress={() => subscribe(p.tier)}
                  disabled={isCurrent || busy === p.tier}
                  testID={`subscribe-${p.tier.replace(/\s/g, "-")}`}
                >
                  {busy === p.tier ? (
                    <ActivityIndicator color={isGold || isFounders ? "#FFF" : "#000"} />
                  ) : (
                    <Text
                      style={[
                        styles.tierBtnText,
                        { color: isGold || isFounders ? "#FFF" : "#000" },
                      ]}
                    >
                      {isCurrent ? "Current plan" : "Select"}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          );
        })}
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
  headline: { ...typography.h1, marginHorizontal: spacing.lg, marginTop: spacing.lg },
  sub: {
    ...typography.body,
    color: colors.textSecondary,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
  },
  tierCard: {
    borderRadius: radius.xl,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
  },
  tierContent: { padding: spacing.lg },
  tierName: { fontSize: 14, fontWeight: "700", letterSpacing: 2, textTransform: "uppercase" },
  tierPrice: { fontSize: 36, fontWeight: "700", marginTop: 6, letterSpacing: -1 },
  perkRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 },
  perkText: { fontSize: 14, fontWeight: "500" },
  tierBtn: {
    marginTop: spacing.lg,
    paddingVertical: 14,
    borderRadius: radius.full,
    alignItems: "center",
  },
  tierBtnText: { fontSize: 14, fontWeight: "700", letterSpacing: 0.3 },
});
