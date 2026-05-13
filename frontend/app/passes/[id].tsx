import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Share,
  Platform,
} from "react-native";
import { useLocalSearchParams, useRouter, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import QRCode from "react-native-qrcode-svg";
import { api, API_BASE } from "../../src/api";
import { colors, typography, spacing, radius } from "../../src/theme";

type RenderedPass = {
  id: string;
  type: "membership" | "loyalty";
  share_token?: string;
  title: string;
  subtitle: string;
  accent: string;
  primary: { label: string; value: string };
  secondary: { label: string; value: string }[];
  perks: string[];
  qr: { token: string; ttl_seconds: number };
  user: { id: string; name: string; email: string };
  issued_at?: string;
};

export default function PassDetail() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [data, setData] = useState<RenderedPass | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [providers, setProviders] = useState({ apple: false, google: false });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"apple" | "google" | null>(null);
  const [ttl, setTtl] = useState(60);
  const refreshTimer = useRef<any>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/passes/${id}`);
      setData(res.data.pass);
      setShareUrl(res.data.share_url);
      setProviders(res.data.providers);
      setTtl(res.data.pass.qr.ttl_seconds || 60);
    } catch (e: any) {
      Alert.alert("Pass unavailable", e?.response?.data?.detail || "Try again.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Auto-rotate the QR JWT every 50s so a scanner always sees a fresh, signed token.
  useEffect(() => {
    if (!data) return;
    const cycle = (data.qr.ttl_seconds || 60) - 10;
    refreshTimer.current && clearInterval(refreshTimer.current);
    refreshTimer.current = setInterval(async () => {
      try {
        const r = await api.get(`/passes/${id}/qr`);
        setData((prev) => (prev ? { ...prev, qr: r.data } : prev));
        setTtl(r.data.ttl_seconds || 60);
      } catch {}
    }, cycle * 1000);
    return () => refreshTimer.current && clearInterval(refreshTimer.current);
  }, [data?.id, id]);

  // Visible countdown.
  useEffect(() => {
    if (!data) return;
    setTtl(data.qr.ttl_seconds || 60);
    const t = setInterval(() => setTtl((v) => (v > 0 ? v - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [data?.qr.token]);

  const addToApple = async () => {
    setBusy("apple");
    try {
      // 503 until APPLE_PASS_TYPE_ID + signing certs are wired into backend env.
      const url = `${API_BASE}/passes/${id}/apple`;
      Alert.alert(
        "Apple Wallet",
        providers.apple
          ? "Opening .pkpass file…"
          : "Apple Wallet is scaffolded but needs Pass Type ID + signing certs on the backend. Once configured, this button will deliver a signed .pkpass."
      );
      // In a real build we'd Linking.openURL(url) to let iOS Wallet intercept.
    } finally {
      setBusy(null);
    }
  };

  const saveToGoogle = async () => {
    setBusy("google");
    try {
      if (!providers.google) {
        Alert.alert(
          "Google Wallet",
          "Google Wallet is scaffolded. Add a Google Wallet API service account + Issuer ID on the backend and this will return a pay.google.com save URL."
        );
        return;
      }
      const r = await api.get(`/passes/${id}/google`);
      // Open the save_url in a browser.
      Alert.alert("Google Wallet", `Save URL: ${r.data.save_url}`);
    } catch (e: any) {
      Alert.alert("Couldn't save", e?.response?.data?.detail || "Try again.");
    } finally {
      setBusy(null);
    }
  };

  const sharePass = async () => {
    if (!shareUrl) return;
    try {
      if (Platform.OS === "web") {
        await navigator.clipboard?.writeText(shareUrl);
        Alert.alert("Copied", "Pass link copied to clipboard.");
      } else {
        await Share.share({ message: `My Barbershop pass: ${shareUrl}` });
      }
    } catch {}
  };

  if (loading || !data) {
    return (
      <View style={[styles.root, { justifyContent: "center", alignItems: "center" }]} testID="pass-loading">
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: 80 }}
      testID="pass-detail-screen"
    >
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12} testID="pass-back">
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{data.type === "membership" ? "Membership" : "Wallet & Loyalty"}</Text>
        <TouchableOpacity onPress={sharePass} hitSlop={12} testID="pass-share">
          <Ionicons name="share-outline" size={22} color={colors.text} />
        </TouchableOpacity>
      </View>

      {/* The card */}
      <View style={[styles.card, { borderColor: data.accent }]}>
        <View style={styles.cardHeaderRow}>
          <View style={[styles.dot, { backgroundColor: data.accent }]} />
          <Text style={styles.eyebrow}>THE BARBERSHOP INC.</Text>
        </View>
        <Text style={styles.cardTitle}>{data.title}</Text>
        <Text style={styles.cardSubtitle}>{data.subtitle}</Text>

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

        {data.perks.length > 0 && (
          <View style={styles.perks}>
            <Text style={styles.perksHead}>Perks</Text>
            {data.perks.map((p) => (
              <View key={p} style={styles.perkRow}>
                <Ionicons name="checkmark-circle" size={14} color={data.accent} />
                <Text style={styles.perkText}>{p}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={[styles.qrWrap, { borderColor: data.accent }]}>
          <QRCode value={data.qr.token} size={172} backgroundColor="#FFFFFF" color="#000000" />
          <Text style={styles.qrLabel}>Refreshes in {ttl}s</Text>
        </View>

        <Text style={styles.cardMember}>{data.user.name.toUpperCase()}</Text>
      </View>

      {/* Native wallet actions */}
      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.actionBtn, busy === "apple" && styles.actionBtnBusy]}
          onPress={addToApple}
          disabled={busy !== null}
          testID="add-to-apple"
        >
          <Ionicons name="logo-apple" size={18} color={colors.text} />
          <Text style={styles.actionLabel}>Add to Apple Wallet</Text>
          {!providers.apple && <Text style={styles.soon}>soon</Text>}
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.actionBtn, busy === "google" && styles.actionBtnBusy]}
          onPress={saveToGoogle}
          disabled={busy !== null}
          testID="add-to-google"
        >
          <Ionicons name="logo-google" size={18} color={colors.text} />
          <Text style={styles.actionLabel}>Save to Google Wallet</Text>
          {!providers.google && <Text style={styles.soon}>soon</Text>}
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionGhost} onPress={sharePass} testID="copy-share-url">
          <Ionicons name="link-outline" size={18} color={colors.gold} />
          <Text style={styles.actionGhostLabel}>{Platform.OS === "web" ? "Copy share link" : "Share pass link"}</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.fineprint}>
        Your pass QR rotates every minute and is cryptographically signed. Staff scan it to greet
        you, check you in, or apply benefits. Anyone with your share link can view the live card.
      </Text>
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
  card: {
    backgroundColor: colors.bgElevated,
    borderRadius: radius.xl,
    borderWidth: 1,
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    padding: spacing.lg,
  },
  cardHeaderRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  eyebrow: { color: colors.gold, fontSize: 10, letterSpacing: 2, fontWeight: "700" },
  cardTitle: { color: colors.text, fontSize: 22, fontWeight: "700", marginTop: 6, letterSpacing: -0.4 },
  cardSubtitle: { color: colors.textSecondary, fontSize: 14, marginTop: 4 },
  primaryBlock: { marginTop: spacing.lg },
  primaryLabel: { fontSize: 10, letterSpacing: 1.5, fontWeight: "700" },
  primaryValue: { color: colors.text, fontSize: 38, fontWeight: "700", letterSpacing: -1, marginTop: 4 },
  secondaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: spacing.md,
    gap: 12,
    flexWrap: "wrap",
  },
  secondaryLabel: { color: colors.textTertiary, fontSize: 10, letterSpacing: 1, fontWeight: "700" },
  secondaryValue: { color: colors.text, fontSize: 14, fontWeight: "600", marginTop: 2 },
  perks: { marginTop: spacing.md, gap: 6 },
  perksHead: { color: colors.textTertiary, fontSize: 10, letterSpacing: 1, fontWeight: "700", marginBottom: 4 },
  perkRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  perkText: { color: colors.text, fontSize: 13 },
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
  cardMember: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "600",
    letterSpacing: 2,
    marginTop: spacing.md,
    textAlign: "center",
  },
  actions: { paddingHorizontal: spacing.lg, marginTop: spacing.lg, gap: 10 },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingVertical: 14,
    borderRadius: radius.md,
    backgroundColor: "#FFFFFF10",
    borderWidth: 1,
    borderColor: colors.border,
  },
  actionBtnBusy: { opacity: 0.6 },
  actionLabel: { color: colors.text, fontSize: 14, fontWeight: "600" },
  soon: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1,
    marginLeft: 6,
  },
  actionGhost: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
  },
  actionGhostLabel: { color: colors.gold, fontSize: 13, fontWeight: "600" },
  fineprint: {
    color: colors.textTertiary,
    fontSize: 11,
    lineHeight: 16,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.lg,
    textAlign: "center",
  },
});
