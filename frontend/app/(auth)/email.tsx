import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../src/api";
import { colors, typography, spacing, radius } from "../../src/theme";

export default function EmailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) {
      Alert.alert("Invalid email", "Please enter a valid email address.");
      return;
    }
    setLoading(true);
    try {
      const res = await api.post("/auth/send-otp", { email: e });
      const devOtp = res.data.dev_otp;
      router.push({ pathname: "/(auth)/otp", params: { email: e, devOtp: devOtp || "" } });
    } catch (err: any) {
      Alert.alert("Error", err?.response?.data?.detail || "Could not send code");
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={styles.root}
    >
      <View style={[styles.header, { paddingTop: insets.top + spacing.md }]}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12} testID="back-btn">
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </TouchableOpacity>
      </View>

      <View style={styles.content}>
        <Text style={styles.overline}>Step 1 of 2</Text>
        <Text style={styles.title}>What's your email?</Text>
        <Text style={styles.sub}>
          We'll send you a 6-digit code to sign in or create your account.
        </Text>

        <TextInput
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          placeholderTextColor={colors.textTertiary}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          style={styles.input}
          testID="email-input"
        />
      </View>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
        <TouchableOpacity
          style={[styles.cta, (!email || loading) && styles.ctaDisabled]}
          onPress={submit}
          disabled={!email || loading}
          testID="send-otp-btn"
        >
          {loading ? (
            <ActivityIndicator color="#000" />
          ) : (
            <Text style={styles.ctaText}>Continue</Text>
          )}
        </TouchableOpacity>
        <Text style={styles.legal}>
          By continuing you agree to our Terms and Privacy Policy.
        </Text>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  content: { paddingHorizontal: spacing.lg, marginTop: spacing.lg, flex: 1 },
  overline: { ...typography.overline, color: colors.gold, marginBottom: spacing.md },
  title: { ...typography.h1, marginBottom: spacing.sm },
  sub: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.xl },
  input: {
    backgroundColor: colors.bgElevated,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: 18,
    fontSize: 17,
    color: colors.text,
  },
  footer: { paddingHorizontal: spacing.lg },
  cta: {
    backgroundColor: colors.gold,
    paddingVertical: 18,
    borderRadius: radius.full,
    alignItems: "center",
  },
  ctaDisabled: { opacity: 0.45 },
  ctaText: { color: "#000", fontSize: 16, fontWeight: "700" },
  legal: { ...typography.small, color: colors.textTertiary, textAlign: "center", marginTop: spacing.md },
});
