import React from "react";
import {
  View,
  Text,
  StyleSheet,
  ImageBackground,
  TouchableOpacity,
  StatusBar,
} from "react-native";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, typography, spacing, radius } from "../../src/theme";

const BG = "https://images.unsplash.com/photo-1628852527238-dbfa36c9d6b1?w=1200&q=85";

export default function Welcome() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root} testID="welcome-screen">
      <StatusBar barStyle="light-content" />
      <ImageBackground source={{ uri: BG }} style={StyleSheet.absoluteFillObject} resizeMode="cover">
        <LinearGradient
          colors={["rgba(0,0,0,0.4)", "rgba(0,0,0,0.85)", "#050505"]}
          locations={[0, 0.55, 1]}
          style={StyleSheet.absoluteFillObject}
        />
      </ImageBackground>

      <View style={[styles.top, { paddingTop: insets.top + spacing.lg }]}>
        <Text style={styles.overline}>The Barbershop Inc.</Text>
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing.lg }]}>
        <Text style={styles.headline}>Grooming,{"\n"}elevated.</Text>
        <Text style={styles.sub}>
          A premium membership ecosystem for men who value precision, status, and consistency.
        </Text>
        <TouchableOpacity
          style={styles.primaryBtn}
          activeOpacity={0.85}
          onPress={() => router.push("/(auth)/email")}
          testID="get-started-btn"
        >
          <Text style={styles.primaryBtnText}>Get Started</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.secondaryBtn}
          activeOpacity={0.7}
          onPress={() => router.push("/(auth)/email")}
          testID="sign-in-btn"
        >
          <Text style={styles.secondaryBtnText}>I'm a member — Sign in</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  top: { paddingHorizontal: spacing.lg },
  overline: { ...typography.overline, color: colors.gold },
  bottom: { marginTop: "auto", paddingHorizontal: spacing.lg },
  headline: { ...typography.h1, fontSize: 44, lineHeight: 48, marginBottom: spacing.md },
  sub: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.xl, maxWidth: 320 },
  primaryBtn: {
    backgroundColor: colors.gold,
    borderRadius: radius.full,
    paddingVertical: 18,
    alignItems: "center",
    marginBottom: spacing.sm,
  },
  primaryBtnText: { color: "#000", fontSize: 16, fontWeight: "700", letterSpacing: 0.2 },
  secondaryBtn: { paddingVertical: 14, alignItems: "center" },
  secondaryBtnText: { color: colors.textSecondary, fontSize: 14, fontWeight: "500" },
});
