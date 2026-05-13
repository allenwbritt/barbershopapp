import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Platform,
} from "react-native";
import { useRouter, useLocalSearchParams, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import QRCode from "react-native-qrcode-svg";
import { api } from "../../src/api";
import { colors, typography, spacing, radius, formatCents } from "../../src/theme";

type Booking = {
  id: string;
  barber_name: string;
  service_name: string;
  duration_min: number;
  price_cents: number;
  slot: string;
  status: string;
  checkin_code: string;
};

export default function AppointmentScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/bookings/${id}`);
      setBooking(res.data);
    } catch (e: any) {
      Alert.alert("Error", e?.response?.data?.detail || "Could not load");
    }
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const checkIn = async () => {
    if (!booking) return;
    setBusy(true);
    try {
      await api.post("/bookings/checkin", { booking_id: booking.id });
      await load();
      Alert.alert("Checked in", `${booking.barber_name} has been notified.`);
    } catch (e: any) {
      Alert.alert("Error", e?.response?.data?.detail || "Try again");
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!booking) return;
    Alert.alert("Cancel appointment?", "This cannot be undone.", [
      { text: "Keep" },
      {
        text: "Cancel booking",
        style: "destructive",
        onPress: async () => {
          setBusy(true);
          try {
            await api.post(`/bookings/${booking.id}/cancel`);
            await load();
          } catch (e: any) {
            Alert.alert("Error", e?.response?.data?.detail || "Try again");
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  if (!booking) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }

  const slot = new Date(booking.slot);
  const canCheckIn = booking.status === "confirmed";
  const canCancel = booking.status === "confirmed";

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: 60 }}
      testID="appointment-screen"
    >
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Appointment</Text>
        <View style={{ width: 26 }} />
      </View>

      <View style={styles.statusBar}>
        <View
          style={[
            styles.statusDot,
            {
              backgroundColor:
                booking.status === "confirmed"
                  ? colors.gold
                  : booking.status === "checked_in"
                  ? colors.success
                  : colors.textTertiary,
            },
          ]}
        />
        <Text style={styles.statusText}>{booking.status.replace("_", " ").toUpperCase()}</Text>
      </View>

      <Text style={styles.service}>{booking.service_name}</Text>
      <Text style={styles.barber}>with {booking.barber_name}</Text>
      <Text style={styles.timeline}>
        {slot.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
        {" · "}
        {slot.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
      </Text>

      {/* QR */}
      <View style={styles.qrCard}>
        <Text style={styles.qrLabel}>SHOW AT CHECK-IN</Text>
        <View style={styles.qrWhite}>
          {Platform.OS !== "web" ? (
            <QRCode value={`BBS:${booking.id}:${booking.checkin_code}`} size={180} backgroundColor="#FFF" color="#000" />
          ) : (
            <View style={styles.qrFallback}>
              <Ionicons name="qr-code" size={120} color="#000" />
            </View>
          )}
        </View>
        <Text style={styles.qrCode} testID="checkin-code">{booking.checkin_code}</Text>
      </View>

      {/* Meta */}
      <View style={styles.metaCard}>
        <View style={styles.metaRow}>
          <Text style={styles.metaLabel}>Duration</Text>
          <Text style={styles.metaValue}>{booking.duration_min} min</Text>
        </View>
        <View style={styles.metaRow}>
          <Text style={styles.metaLabel}>Service price</Text>
          <Text style={styles.metaValue}>{formatCents(booking.price_cents)}</Text>
        </View>
        <View style={styles.metaRow}>
          <Text style={styles.metaLabel}>Payment</Text>
          <Text style={styles.metaValue}>Wallet</Text>
        </View>
      </View>

      {canCheckIn && (
        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={checkIn}
          disabled={busy}
          testID="checkin-btn"
        >
          {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryText}>I'm here — Check in</Text>}
        </TouchableOpacity>
      )}
      {canCancel && (
        <TouchableOpacity style={styles.dangerBtn} onPress={cancel} disabled={busy} testID="cancel-btn">
          <Text style={styles.dangerText}>Cancel appointment</Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
  },
  headerTitle: { color: colors.text, fontSize: 16, fontWeight: "600" },
  statusBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { color: colors.gold, fontSize: 11, fontWeight: "700", letterSpacing: 1.5 },
  service: { ...typography.h1, marginHorizontal: spacing.lg, marginTop: spacing.sm },
  barber: { color: colors.textSecondary, fontSize: 15, marginHorizontal: spacing.lg, marginTop: 4 },
  timeline: { color: colors.gold, fontSize: 14, marginHorizontal: spacing.lg, marginTop: spacing.md, fontWeight: "600" },
  qrCard: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.borderGold,
    borderRadius: radius.xl,
    alignItems: "center",
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
  },
  qrLabel: { ...typography.overline, color: colors.gold, fontSize: 10 },
  qrWhite: {
    marginTop: spacing.md,
    backgroundColor: "#FFF",
    padding: 16,
    borderRadius: radius.md,
  },
  qrFallback: { width: 180, height: 180, alignItems: "center", justifyContent: "center" },
  qrCode: {
    color: colors.text,
    fontSize: 22,
    fontWeight: "700",
    letterSpacing: 4,
    marginTop: spacing.md,
    fontVariant: ["tabular-nums"],
  },
  metaCard: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  metaRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 10 },
  metaLabel: { color: colors.textSecondary, fontSize: 13 },
  metaValue: { color: colors.text, fontSize: 13, fontWeight: "600" },
  primaryBtn: {
    backgroundColor: colors.gold,
    borderRadius: radius.full,
    paddingVertical: 16,
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    alignItems: "center",
  },
  primaryText: { color: "#000", fontSize: 15, fontWeight: "700" },
  dangerBtn: {
    borderRadius: radius.full,
    paddingVertical: 14,
    marginHorizontal: spacing.lg,
    marginTop: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },
  dangerText: { color: colors.error, fontSize: 14, fontWeight: "600" },
});
