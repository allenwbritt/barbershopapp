/**
 * Staff in-shop check-in scanner.
 * Paste or scan a customer's pass QR token → backend posts to
 * /api/bookings/scan-checkin and the customer's next confirmed booking
 * is flipped to checked_in. Works as a fallback before the native
 * camera-scanner is wired into a barber device.
 */
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../src/api";
import { colors, spacing, radius, typography } from "../../src/theme";

export default function AdminScan() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState<any[]>([]);
  const [lastScan, setLastScan] = useState<any | null>(null);

  const scanWith = async (path: "scan" | "nfc-tag", body: any) => {
    setBusy(true);
    try {
      if (path === "scan") {
        // First, verify identity via admin scan to greet the customer.
        const id = await api.post("/admin/passes/scan", { token: body.qr_token });
        const ck = await api.post("/bookings/scan-checkin", body);
        const item = { ...id.data, checkin: ck.data, at: new Date().toISOString() };
        setLastScan(item);
        setRecent((prev) => [item, ...prev].slice(0, 8));
        setToken("");
      } else {
        const ck = await api.post("/checkins/nfc", body);
        const item = { checkin: ck.data, at: new Date().toISOString() };
        setLastScan(item);
        setRecent((prev) => [item, ...prev].slice(0, 8));
      }
    } catch (e: any) {
      Alert.alert("Scan failed", e?.response?.data?.detail || "Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: 80 }}
      testID="admin-scan-screen"
    >
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Check-in scanner</Text>
        <View style={{ width: 26 }} />
      </View>

      <Text style={styles.subhead}>
        Paste a customer's pass QR token (or an NFC tag ID). The customer's next confirmed
        appointment is checked in instantly.
      </Text>

      <View style={styles.card}>
        <Text style={styles.label}>QR token</Text>
        <TextInput
          style={styles.input}
          placeholder="eyJhbGciOi…"
          placeholderTextColor={colors.textTertiary}
          value={token}
          onChangeText={setToken}
          autoCapitalize="none"
          autoCorrect={false}
          multiline
          testID="scan-input"
        />
        <TouchableOpacity
          style={[styles.btn, (!token || busy) && { opacity: 0.5 }]}
          disabled={!token || busy}
          onPress={() => scanWith("scan", { qr_token: token.trim() })}
          testID="scan-btn"
        >
          {busy ? (
            <ActivityIndicator color="#000" />
          ) : (
            <>
              <Ionicons name="qr-code-outline" size={18} color="#000" />
              <Text style={styles.btnText}>Check in via QR</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {lastScan && (
        <View style={styles.result} testID="scan-result">
          <View style={styles.resultHead}>
            <Ionicons name="checkmark-circle" size={20} color={colors.gold} />
            <Text style={styles.resultTitle}>Checked in</Text>
          </View>
          {lastScan.customer && (
            <Text style={styles.resultLine}>
              <Text style={{ color: colors.textSecondary }}>Customer: </Text>
              {lastScan.customer.name || lastScan.customer.email}
            </Text>
          )}
          <Text style={styles.resultLine}>
            <Text style={{ color: colors.textSecondary }}>Booking: </Text>
            {lastScan.checkin?.booking_id}
          </Text>
          <Text style={styles.resultLine}>
            <Text style={{ color: colors.textSecondary }}>Source: </Text>
            {lastScan.checkin?.source}
          </Text>
        </View>
      )}

      {recent.length > 0 && (
        <View style={{ marginTop: spacing.xl }}>
          <Text style={styles.section}>Recent scans</Text>
          {recent.map((r, i) => (
            <View key={i} style={styles.recentRow}>
              <Ionicons name="time-outline" size={14} color={colors.textTertiary} />
              <Text style={styles.recentText}>
                {r.customer?.name || r.customer?.email || "Customer"} ·{" "}
                <Text style={{ color: colors.textTertiary }}>{r.checkin?.source}</Text>
              </Text>
              <Text style={styles.recentTime}>
                {new Date(r.at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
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
  subhead: {
    color: colors.textSecondary,
    fontSize: 13,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.sm,
    lineHeight: 19,
  },
  card: {
    margin: spacing.lg,
    padding: spacing.md,
    backgroundColor: colors.bgElevated,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  label: { color: colors.textSecondary, fontSize: 11, letterSpacing: 1, fontWeight: "700" },
  input: {
    color: colors.text,
    fontSize: 13,
    minHeight: 80,
    marginTop: 8,
    padding: 10,
    backgroundColor: colors.bgFloating,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  btn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 12,
    backgroundColor: colors.gold,
    paddingVertical: 12,
    borderRadius: radius.md,
  },
  btnText: { color: "#000", fontWeight: "800", letterSpacing: 0.3 },
  result: {
    marginHorizontal: spacing.lg,
    padding: spacing.md,
    backgroundColor: colors.bgElevated,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderGold,
    gap: 4,
  },
  resultHead: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 },
  resultTitle: { color: colors.text, fontWeight: "700", fontSize: 14 },
  resultLine: { color: colors.text, fontSize: 13 },
  section: { ...typography.overline, marginHorizontal: spacing.lg, marginBottom: spacing.sm },
  recentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: spacing.lg,
    paddingVertical: 8,
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
  },
  recentText: { color: colors.text, fontSize: 13, flex: 1 },
  recentTime: { color: colors.textSecondary, fontSize: 11 },
});
