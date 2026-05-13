import React, { useEffect, useRef } from "react";
import { View, StyleSheet, Animated, Easing, Text, Image } from "react-native";
import { colors, typography, spacing } from "./theme";

type Barber = {
  id: string;
  name: string;
  avatar_url: string;
  status: string;
  next_opening_min: number;
};

const STATUS_LABEL: Record<string, { label: string; color: string }> = {
  available: { label: "Available now", color: colors.success },
  busy: { label: "Busy", color: colors.warning },
  running_behind: { label: "Running behind", color: colors.error },
  off: { label: "Off", color: colors.textTertiary },
};

const Ring = ({ delay, size }: { delay: number; size: number }) => {
  const scale = useRef(new Animated.Value(0.6)).current;
  const opacity = useRef(new Animated.Value(0.7)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.parallel([
        Animated.timing(scale, {
          toValue: 1.6,
          duration: 3200,
          delay,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 3200,
          delay,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [delay, scale, opacity]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.ring,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          transform: [{ scale }],
          opacity,
        },
      ]}
    />
  );
};

export default function BarberRadar({ barbers }: { barbers: Barber[] }) {
  const top = barbers.slice(0, 4);
  const positions = [
    { top: 12, left: "50%", marginLeft: -22 },
    { top: "50%", right: 8, marginTop: -22 },
    { bottom: 12, left: "50%", marginLeft: -22 },
    { top: "50%", left: 8, marginTop: -22 },
  ] as const;

  return (
    <View style={styles.wrapper}>
      <View style={styles.radar}>
        <Ring delay={0} size={220} />
        <Ring delay={1000} size={220} />
        <Ring delay={2000} size={220} />
        <View style={styles.coreOuter}>
          <View style={styles.core}>
            <Text style={styles.coreLabel}>LIVE</Text>
            <Text style={styles.coreNum}>{top.filter((b) => b.status === "available").length}</Text>
            <Text style={styles.coreSub}>available</Text>
          </View>
        </View>

        {top.map((b, i) => (
          <View key={b.id} style={[styles.node, positions[i] as any]}>
            <View
              style={[
                styles.nodeRing,
                { borderColor: STATUS_LABEL[b.status]?.color || colors.textTertiary },
              ]}
            >
              <Image source={{ uri: b.avatar_url }} style={styles.avatar} />
            </View>
          </View>
        ))}
      </View>

      <View style={styles.legend}>
        {top.map((b) => {
          const s = STATUS_LABEL[b.status] || STATUS_LABEL.off;
          return (
            <View key={b.id} style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: s.color }]} />
              <Text style={styles.legendName} numberOfLines={1}>
                {b.name.split(" ")[0]}
              </Text>
              <Text style={styles.legendStatus}>
                {b.status === "available" ? "Now" : `${b.next_opening_min}m`}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { alignItems: "center" },
  radar: {
    width: 280,
    height: 280,
    alignItems: "center",
    justifyContent: "center",
  },
  ring: {
    position: "absolute",
    borderWidth: 1,
    borderColor: "rgba(212,175,55,0.35)",
  },
  coreOuter: {
    width: 110,
    height: 110,
    borderRadius: 55,
    borderWidth: 1,
    borderColor: colors.borderGold,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(212,175,55,0.06)",
  },
  core: { alignItems: "center" },
  coreLabel: { ...typography.overline, color: colors.gold, fontSize: 9 },
  coreNum: { color: colors.text, fontSize: 36, fontWeight: "700", letterSpacing: -1, marginTop: 2 },
  coreSub: { color: colors.textSecondary, fontSize: 11, marginTop: -2 },
  node: { position: "absolute" },
  nodeRing: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    overflow: "hidden",
    backgroundColor: colors.bgFloating,
  },
  avatar: { width: "100%", height: "100%" },
  legend: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    marginTop: spacing.md,
    gap: 14,
  },
  legendItem: { flexDirection: "row", alignItems: "center" },
  dot: { width: 6, height: 6, borderRadius: 3, marginRight: 6 },
  legendName: { color: colors.text, fontSize: 12, fontWeight: "600", marginRight: 4 },
  legendStatus: { color: colors.textSecondary, fontSize: 11 },
});
