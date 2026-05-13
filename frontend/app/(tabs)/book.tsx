import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Alert,
  ActivityIndicator,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../src/api";
import { colors, typography, spacing, radius, formatCents } from "../../src/theme";

type Service = { id: string; name: string; duration_min: number; price_cents: number; description: string };
type Barber = { id: string; name: string; title: string; avatar_url: string; status: string; rating: number };

const TODAY_HOURS = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18];

export default function Book() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [services, setServices] = useState<Service[]>([]);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [service, setService] = useState<Service | null>(null);
  const [barber, setBarber] = useState<Barber | null>(null);
  const [slotHour, setSlotHour] = useState<number | null>(null);
  const [dayOffset, setDayOffset] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, b] = await Promise.all([api.get("/services"), api.get("/barbers")]);
      setServices(s.data);
      setBarbers(b.data);
    } catch {}
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const days = useMemo(() => {
    const arr: { offset: number; label: string; sub: string }[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i);
      arr.push({
        offset: i,
        label: i === 0 ? "Today" : d.toLocaleDateString(undefined, { weekday: "short" }),
        sub: d.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
      });
    }
    return arr;
  }, []);

  const slotISO = () => {
    if (slotHour == null) return null;
    const d = new Date();
    d.setDate(d.getDate() + dayOffset);
    d.setHours(slotHour, 0, 0, 0);
    return d.toISOString();
  };

  const submit = async () => {
    if (!service || !barber || slotHour == null) {
      Alert.alert("Incomplete", "Choose a service, barber and time.");
      return;
    }
    setSubmitting(true);
    try {
      const slot = slotISO()!;
      const res = await api.post("/bookings", {
        service_id: service.id,
        barber_id: barber.id,
        slot,
      });
      router.push({ pathname: "/appointment/[id]", params: { id: res.data.id } });
    } catch (e: any) {
      Alert.alert("Booking failed", e?.response?.data?.detail || "Try again");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingBottom: 140, paddingTop: insets.top + spacing.md }}
      testID="book-screen"
    >
      <Text style={styles.title}>Book</Text>
      <Text style={styles.sub}>Three taps to a sharper you.</Text>

      {/* Service */}
      <Text style={styles.section}>1. Service</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
        <View style={{ flexDirection: "row", paddingHorizontal: spacing.lg, gap: 10 }}>
          {services.map((s) => {
            const active = service?.id === s.id;
            return (
              <TouchableOpacity
                key={s.id}
                style={[styles.serviceCard, active && styles.serviceCardActive]}
                onPress={() => setService(s)}
                activeOpacity={0.85}
                testID={`service-${s.id}`}
              >
                <Text style={[styles.serviceName, active && { color: "#000" }]}>{s.name}</Text>
                <Text style={[styles.serviceMeta, active && { color: "rgba(0,0,0,0.6)" }]}>
                  {s.duration_min} min · {formatCents(s.price_cents)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      {/* Barber */}
      <Text style={styles.section}>2. Barber</Text>
      <View style={{ paddingHorizontal: spacing.lg, marginTop: 10, gap: 10 }}>
        {barbers.map((b) => {
          const active = barber?.id === b.id;
          return (
            <TouchableOpacity
              key={b.id}
              activeOpacity={0.85}
              style={[styles.barberRow, active && styles.barberRowActive]}
              onPress={() => setBarber(b)}
              testID={`barber-${b.id}`}
            >
              <Image source={{ uri: b.avatar_url }} style={styles.barberAvatar} />
              <View style={{ flex: 1 }}>
                <Text style={styles.barberName}>{b.name}</Text>
                <Text style={styles.barberTitle}>{b.title}</Text>
                <View style={{ flexDirection: "row", alignItems: "center", marginTop: 4, gap: 4 }}>
                  <Ionicons name="star" size={11} color={colors.gold} />
                  <Text style={styles.barberRating}>{b.rating}</Text>
                  <Text
                    style={[
                      styles.statusPill,
                      { color: b.status === "available" ? colors.success : colors.warning },
                    ]}
                  >
                    · {b.status.replace("_", " ")}
                  </Text>
                </View>
              </View>
              <View style={[styles.radio, active && styles.radioActive]}>
                {active && <View style={styles.radioInner} />}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Day + Slot */}
      <Text style={styles.section}>3. Time</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
        <View style={{ flexDirection: "row", paddingHorizontal: spacing.lg, gap: 8 }}>
          {days.map((d) => {
            const active = d.offset === dayOffset;
            return (
              <TouchableOpacity
                key={d.offset}
                onPress={() => setDayOffset(d.offset)}
                style={[styles.dayChip, active && styles.dayChipActive]}
                testID={`day-${d.offset}`}
              >
                <Text style={[styles.dayLabel, active && { color: "#000" }]}>{d.label}</Text>
                <Text style={[styles.daySub, active && { color: "rgba(0,0,0,0.6)" }]}>{d.sub}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>
      <View style={styles.slotGrid}>
        {TODAY_HOURS.map((h) => {
          const active = slotHour === h;
          const label = `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? "AM" : "PM"}`;
          return (
            <TouchableOpacity
              key={h}
              style={[styles.slot, active && styles.slotActive]}
              onPress={() => setSlotHour(h)}
              testID={`slot-${h}`}
            >
              <Text style={[styles.slotText, active && { color: "#000" }]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* CTA */}
      <TouchableOpacity
        style={[styles.cta, (!service || !barber || slotHour == null) && styles.ctaDisabled]}
        onPress={submit}
        disabled={!service || !barber || slotHour == null || submitting}
        testID="confirm-booking-btn"
      >
        {submitting ? (
          <ActivityIndicator color="#000" />
        ) : (
          <Text style={styles.ctaText}>
            {service && barber && slotHour != null
              ? `Confirm — ${formatCents(service.price_cents)}`
              : "Choose service, barber and time"}
          </Text>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  title: { ...typography.h1, marginHorizontal: spacing.lg },
  sub: { ...typography.body, color: colors.textSecondary, marginHorizontal: spacing.lg, marginTop: 4 },
  section: { ...typography.overline, marginHorizontal: spacing.lg, marginTop: spacing.xl },
  serviceCard: {
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    borderRadius: radius.md,
    minWidth: 150,
  },
  serviceCardActive: { backgroundColor: colors.gold, borderColor: colors.gold },
  serviceName: { color: colors.text, fontSize: 14, fontWeight: "700" },
  serviceMeta: { color: colors.textSecondary, fontSize: 12, marginTop: 4 },
  barberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: colors.bgElevated,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  barberRowActive: { borderColor: colors.gold, backgroundColor: "rgba(212,175,55,0.04)" },
  barberAvatar: { width: 50, height: 50, borderRadius: 25, backgroundColor: colors.bgFloating },
  barberName: { color: colors.text, fontSize: 15, fontWeight: "700" },
  barberTitle: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
  barberRating: { color: colors.gold, fontSize: 12, fontWeight: "600" },
  statusPill: { fontSize: 11, fontWeight: "500", marginLeft: 4 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  radioActive: { borderColor: colors.gold },
  radioInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.gold },
  dayChip: {
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: "center",
    minWidth: 72,
  },
  dayChipActive: { backgroundColor: colors.gold, borderColor: colors.gold },
  dayLabel: { color: colors.text, fontSize: 13, fontWeight: "700" },
  daySub: { color: colors.textSecondary, fontSize: 11, marginTop: 2 },
  slotGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.md,
  },
  slot: {
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minWidth: 86,
    alignItems: "center",
  },
  slotActive: { backgroundColor: colors.gold, borderColor: colors.gold },
  slotText: { color: colors.text, fontSize: 13, fontWeight: "600" },
  cta: {
    backgroundColor: colors.gold,
    borderRadius: radius.full,
    paddingVertical: 18,
    alignItems: "center",
    marginHorizontal: spacing.lg,
    marginTop: spacing.xl,
  },
  ctaDisabled: { opacity: 0.4 },
  ctaText: { color: "#000", fontSize: 15, fontWeight: "700" },
});
