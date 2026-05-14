/**
 * NotificationToast
 * Floating banner that surfaces new in-app notifications when the
 * app is open. Acts as the FCM fallback so users still feel the
 * pulse of the system without any push provider configured.
 */
import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet, Text, TouchableOpacity, View, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNotifications } from "./NotificationsContext";
import { colors, radius, spacing } from "./theme";

const EVENT_ICON: Record<string, any> = {
  welcome: "sparkles-outline",
  booking_confirmed: "checkmark-circle-outline",
  booking_cancelled: "close-circle-outline",
  booking_rescheduled: "swap-horizontal-outline",
  appointment_reminder: "alarm-outline",
  barber_ready: "cut-outline",
  wallet_low: "wallet-outline",
  wallet_reload: "card-outline",
  wallet_adjusted: "wallet-outline",
  referral_reward: "gift-outline",
  membership_updated: "ribbon-outline",
  broadcast: "megaphone-outline",
  checkin: "qr-code-outline",
};

export const NotificationToast: React.FC = () => {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { toast, dismissToast, markRead } = useNotifications();
  const translate = useRef(new Animated.Value(-120)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (toast) {
      Animated.parallel([
        Animated.spring(translate, { toValue: 0, useNativeDriver: Platform.OS !== "web", bounciness: 6, speed: 14 }),
        Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: Platform.OS !== "web" }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(translate, { toValue: -120, duration: 220, useNativeDriver: Platform.OS !== "web" }),
        Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: Platform.OS !== "web" }),
      ]).start();
    }
  }, [toast?.id, translate, opacity]);

  if (!toast) return null;

  const iconName = EVENT_ICON[toast.event || toast.type] || "notifications-outline";

  const onOpen = async () => {
    await markRead(toast.id);
    dismissToast();
    router.push("/notifications");
  };

  return (
    <Animated.View
      style={[
        styles.wrap,
        { top: insets.top + spacing.sm, opacity, transform: [{ translateY: translate }] },
      ]}
      pointerEvents="box-none"
      testID="notif-toast"
    >
      <TouchableOpacity
        activeOpacity={0.9}
        style={styles.card}
        onPress={onOpen}
        testID="notif-toast-open"
      >
        <View style={styles.iconWrap}>
          <Ionicons name={iconName} size={18} color={colors.gold} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>{toast.title}</Text>
          <Text style={styles.body} numberOfLines={2}>{toast.body}</Text>
        </View>
        <TouchableOpacity onPress={dismissToast} hitSlop={12} testID="notif-toast-dismiss">
          <Ionicons name="close" size={18} color={colors.textTertiary} />
        </TouchableOpacity>
      </TouchableOpacity>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: spacing.md,
    right: spacing.md,
    zIndex: 1000,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.bgFloating,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderGold,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    shadowColor: "#000",
    shadowOpacity: 0.4,
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 14,
    elevation: 8,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(212,175,55,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: colors.text, fontSize: 14, fontWeight: "700" },
  body: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
});

export default NotificationToast;
