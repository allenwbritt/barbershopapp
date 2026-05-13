import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Platform,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../src/api";
import { useAuth } from "../../src/AuthContext";
import { colors, typography, spacing, radius } from "../../src/theme";

export default function AdminLogin() {
  const router = useRouter();
  const { signIn, user } = useAuth();
  const [step, setStep] = useState<"email" | "otp">("email");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user && ["admin", "owner", "manager"].includes(user.role)) {
      router.replace("/admin");
    }
  }, [user, router]);

  const sendOtp = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setError("Enter a valid email");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await api.post("/auth/send-otp", { email: email.trim().toLowerCase() });
      setDevOtp(res.data.dev_otp || null);
      setStep("otp");
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Failed to send OTP");
    } finally {
      setLoading(false);
    }
  };

  const verifyOtp = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await api.post("/auth/verify-otp", { email: email.trim().toLowerCase(), otp });
      const u = res.data.user;
      if (!["admin", "owner", "manager"].includes(u.role)) {
        Alert.alert("Access denied", "This account is not an admin.");
        setLoading(false);
        return;
      }
      await signIn(res.data.token, u);
      router.replace("/admin");
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Invalid OTP");
      setOtp("");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      <View style={styles.card}>
        <View style={styles.brand}>
          <View style={styles.mark}>
            <Text style={styles.markText}>B</Text>
          </View>
          <Text style={styles.title}>Operator console</Text>
          <Text style={styles.sub}>The Barbershop Inc.</Text>
        </View>

        {step === "email" ? (
          <>
            <Text style={styles.label}>Admin email</Text>
            <View style={styles.inputRow}>
              <Ionicons name="mail-outline" size={18} color={colors.textSecondary} />
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="admin@bbs.com"
                placeholderTextColor={colors.textTertiary}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoFocus
                style={styles.input}
                testID="admin-email-input"
                onSubmitEditing={sendOtp}
              />
            </View>
            <TouchableOpacity
              style={[styles.cta, (!email || loading) && { opacity: 0.5 }]}
              onPress={sendOtp}
              disabled={!email || loading}
              testID="admin-send-otp-btn"
            >
              {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.ctaText}>Send code</Text>}
            </TouchableOpacity>
            <Text style={styles.hint}>
              Default admin: <Text style={{ color: colors.gold }}>admin@bbs.com</Text>
            </Text>
          </>
        ) : (
          <>
            <Text style={styles.label}>6-digit code</Text>
            <View style={styles.inputRow}>
              <Ionicons name="keypad-outline" size={18} color={colors.textSecondary} />
              <TextInput
                value={otp}
                onChangeText={(v) => setOtp(v.replace(/\D/g, "").slice(0, 6))}
                placeholder="123456"
                placeholderTextColor={colors.textTertiary}
                keyboardType="number-pad"
                autoFocus
                style={[styles.input, { letterSpacing: 6 }]}
                testID="admin-otp-input"
                onSubmitEditing={verifyOtp}
              />
            </View>
            {devOtp ? (
              <View style={styles.devHint}>
                <Text style={styles.devHintText}>Dev mode • Code: {devOtp}</Text>
              </View>
            ) : null}
            <TouchableOpacity
              style={[styles.cta, (otp.length !== 6 || loading) && { opacity: 0.5 }]}
              onPress={verifyOtp}
              disabled={otp.length !== 6 || loading}
              testID="admin-verify-otp-btn"
            >
              {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.ctaText}>Sign in</Text>}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { setStep("email"); setOtp(""); setDevOtp(null); }}>
              <Text style={styles.back}>← Use different email</Text>
            </TouchableOpacity>
          </>
        )}

        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", padding: spacing.lg },
  card: {
    width: Platform.OS === "web" ? 420 : "100%",
    maxWidth: 420,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xl,
    padding: spacing.xl,
  },
  brand: { alignItems: "center", marginBottom: spacing.lg },
  mark: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: colors.gold,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  markText: { color: "#000", fontWeight: "800", fontSize: 28 },
  title: { ...typography.h3, color: colors.text },
  sub: { ...typography.small, color: colors.gold, marginTop: 4, letterSpacing: 1 },
  label: { ...typography.overline, marginBottom: 8 },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.bgFloating,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
  },
  input: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 14 },
  cta: {
    backgroundColor: colors.gold,
    paddingVertical: 14,
    borderRadius: radius.full,
    alignItems: "center",
    marginTop: spacing.lg,
  },
  ctaText: { color: "#000", fontSize: 14, fontWeight: "700" },
  hint: { ...typography.small, textAlign: "center", marginTop: spacing.md },
  back: { color: colors.gold, fontSize: 12, fontWeight: "600", textAlign: "center", marginTop: spacing.md },
  devHint: {
    marginTop: spacing.md,
    backgroundColor: "rgba(212,175,55,0.08)",
    borderColor: colors.borderGold,
    borderWidth: 1,
    padding: 10,
    borderRadius: radius.sm,
  },
  devHintText: { color: colors.gold, fontSize: 12, fontWeight: "600", textAlign: "center" },
  error: { color: colors.error, fontSize: 13, textAlign: "center", marginTop: spacing.md },
});
