/**
 * Public, unauthenticated web pass viewer.
 *
 * URL: /pass/<share_token>
 * Backed by GET /api/passes/public/<share_token>.
 * Used for deep links, lock-screen widgets, or shared links.
 */
import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
} from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import QRCode from "react-native-qrcode-svg";
import axios from "axios";
import { API_BASE } from "../../src/api";
import { colors, spacing, radius } from "../../src/theme";

type RenderedPass = {
  id: string;
  type: "membership" | "loyalty";
  title: string;
  subtitle: string;
  accent: string;
  primary: { label: string; value: string };
  secondary: { label: string; value: string }[];
  perks: string[];
  qr: { token: string; ttl_seconds: number };
  user: { name: string };
};

export default function PublicPass() {
  const insets = useSafeAreaInsets();
  const { token } = useLocalSearchParams<{ token: string }>();
  const [data, setData] = useState<RenderedPass | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ttl, setTtl] = useState(60);

  const load = useCallback(async () => {
    try {
      const res = await axios.get(`${API_BASE}/passes/public/${token}`);
      setData(res.data);
      setTtl(res.data.qr.ttl_seconds || 60);
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Pass not found");
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  // Auto-refresh the QR every (ttl-10)s so the pass stays valid forever.
  useEffect(() => {
    if (!data) return;
    const cycle = Math.max(20, (data.qr.ttl_seconds || 60) - 10);
    const id = setInterval(load, cycle * 1000);
    return () => clearInterval(id);
  }, [data?.id, load]);

  // Visible countdown.
  useEffect(() => {
    if (!data) return;
    setTtl(data.qr.ttl_seconds || 60);
    const t = setInterval(() => setTtl((v) => (v > 0 ? v - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [data?.qr.token]);

  if (error) {
    return (
      <View style={[styles.root, styles.center]}>
        <Ionicons name="card-outline" size={32} color={colors.textTertiary} />
        <Text style={styles.errorText}>{error}</Text>
      </View>
    );
  }

  if (!data) {
    return (
      <View style={[styles.root, styles.center]} testID="public-pass-loading">
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingTop: insets.top + spacing.lg, paddingBottom: 60 }}
      testID="public-pass-screen"
    >
      <Text style={styles.brand}>THE BARBERSHOP INC.</Text>

      <View style={[styles.card, { borderColor: data.accent }]}>
        <Text style={[styles.eyebrow, { color: data.accent }]}>
          {data.type === "membership" ? "MEMBERSHIP" : "LOYALTY & WALLET"}
        </Text>
        <Text style={styles.title}>{data.title}</Text>
        <Text style={styles.subtitle}>{data.subtitle}</Text>

        <View style={styles.primaryBlock}>
          <Text style={[styles.primaryLabel, { color: data.accent }]}>{data.primary.label}</Text>
          <Text style={styles.primaryValue}>{data.primary.value}</Text>
        </View>

        <View style={styles.secondaryRow}>
          {data.secondary.map((s) => (
            <View key={s.label}>
              <Text style={styles.secondaryLabel}>{s.label}</Text>
              <Text style={styles.secondaryValue}>{s.value}</Text>
            </View>
          ))}
        </View>

        <View style={[styles.qrWrap, { borderColor: data.accent }]}>
          <QRCode value={data.qr.token} size={180} backgroundColor="#FFFFFF" color="#000000" />
          <Text style={styles.qrLabel}>Refreshes in {ttl}s</Text>
        </View>

        <Text style={styles.member}>{data.user.name.toUpperCase()}</Text>
      </View>

      <Text style={styles.fineprint}>
        Show this code to staff to be greeted, checked in, or to redeem perks. The barcode
        rotates each minute and is cryptographically signed.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { justifyContent: "center", alignItems: "center", gap: 12 },
  errorText: { color: colors.textSecondary, fontSize: 14 },
  brand: {
    color: colors.gold,
    fontSize: 11,
    letterSpacing: 3,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: spacing.lg,
  },
  card: {
    backgroundColor: colors.bgElevated,
    borderRadius: radius.xl,
    borderWidth: 1,
    marginHorizontal: spacing.lg,
    padding: spacing.lg,
  },
  eyebrow: { fontSize: 10, letterSpacing: 2, fontWeight: "700" },
  title: { color: colors.text, fontSize: 24, fontWeight: "700", marginTop: 8, letterSpacing: -0.4 },
  subtitle: { color: colors.textSecondary, fontSize: 14, marginTop: 4 },
  primaryBlock: { marginTop: spacing.lg },
  primaryLabel: { fontSize: 10, letterSpacing: 1.5, fontWeight: "700" },
  primaryValue: { color: colors.text, fontSize: 40, fontWeight: "700", letterSpacing: -1, marginTop: 4 },
  secondaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: spacing.md,
    gap: 12,
    flexWrap: "wrap",
  },
  secondaryLabel: { color: colors.textTertiary, fontSize: 10, letterSpacing: 1, fontWeight: "700" },
  secondaryValue: { color: colors.text, fontSize: 14, fontWeight: "600", marginTop: 2 },
  qrWrap: {
    alignSelf: "center",
    marginTop: spacing.lg,
    padding: spacing.md,
    backgroundColor: "#FFFFFF",
    borderRadius: radius.lg,
    borderWidth: 2,
    alignItems: "center",
  },
  qrLabel: { color: "#444", fontSize: 11, marginTop: 6, fontWeight: "600", letterSpacing: 0.3 },
  member: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "600",
    letterSpacing: 2,
    marginTop: spacing.md,
    textAlign: "center",
  },
  fineprint: {
    color: colors.textTertiary,
    fontSize: 11,
    lineHeight: 16,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.lg,
    textAlign: "center",
  },
});
