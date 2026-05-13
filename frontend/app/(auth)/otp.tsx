import React, { useEffect, useRef, useState } from "react";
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
import { useRouter, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../src/api";
import { useAuth } from "../../src/AuthContext";
import { colors, typography, spacing, radius } from "../../src/theme";

const OTP_LEN = 6;

export default function OtpScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { email, devOtp } = useLocalSearchParams<{ email: string; devOtp?: string }>();
  const { signIn } = useAuth();
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 300);
  }, []);

  const verify = async (code: string) => {
    setLoading(true);
    try {
      const res = await api.post("/auth/verify-otp", { email, otp: code });
      await signIn(res.data.token, res.data.user);
      router.replace("/(tabs)/home");
    } catch (err: any) {
      Alert.alert("Invalid code", err?.response?.data?.detail || "Try again");
      setOtp("");
    } finally {
      setLoading(false);
    }
  };

  const onChange = (val: string) => {
    const clean = val.replace(/\D/g, "").slice(0, OTP_LEN);
    setOtp(clean);
    if (clean.length === OTP_LEN) verify(clean);
  };

  const resend = async () => {
    try {
      await api.post("/auth/send-otp", { email });
      Alert.alert("Sent", "A new code is on its way.");
    } catch {}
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
        <Text style={styles.overline}>Step 2 of 2</Text>
        <Text style={styles.title}>Enter your code</Text>
        <Text style={styles.sub}>
          Sent to <Text style={{ color: colors.text }}>{email}</Text>
        </Text>

        <TouchableOpacity activeOpacity={1} onPress={() => inputRef.current?.focus()}>
          <View style={styles.boxes}>
            {Array.from({ length: OTP_LEN }).map((_, i) => (
              <View
                key={i}
                style={[
                  styles.box,
                  otp.length === i && styles.boxActive,
                  otp[i] && styles.boxFilled,
                ]}
              >
                <Text style={styles.boxText}>{otp[i] || ""}</Text>
              </View>
            ))}
          </View>
        </TouchableOpacity>

        <TextInput
          ref={inputRef}
          value={otp}
          onChangeText={onChange}
          keyboardType="number-pad"
          maxLength={OTP_LEN}
          style={styles.hiddenInput}
          testID="otp-input"
        />

        {devOtp ? (
          <View style={styles.devHint} testID="dev-otp-hint">
            <Text style={styles.devHintText}>Dev mode • Your code: {devOtp}</Text>
          </View>
        ) : null}

        <TouchableOpacity onPress={resend} style={{ marginTop: spacing.lg, alignSelf: "center" }}>
          <Text style={styles.resend}>Resend code</Text>
        </TouchableOpacity>

        {loading && (
          <ActivityIndicator color={colors.gold} style={{ marginTop: spacing.lg }} />
        )}
      </View>

      <View style={{ height: insets.bottom + spacing.md }} />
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
  boxes: { flexDirection: "row", justifyContent: "space-between", marginTop: spacing.md },
  box: {
    width: 48,
    height: 60,
    borderRadius: radius.md,
    backgroundColor: colors.bgFloating,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  boxActive: { borderColor: colors.gold },
  boxFilled: { borderColor: colors.gold, backgroundColor: "rgba(212,175,55,0.08)" },
  boxText: { color: colors.text, fontSize: 22, fontWeight: "600" },
  hiddenInput: { position: "absolute", opacity: 0, height: 1, width: 1 },
  devHint: {
    marginTop: spacing.lg,
    backgroundColor: "rgba(212,175,55,0.08)",
    borderColor: colors.borderGold,
    borderWidth: 1,
    padding: spacing.md,
    borderRadius: radius.md,
  },
  devHintText: { color: colors.gold, fontSize: 13, fontWeight: "600", textAlign: "center" },
  resend: { color: colors.gold, fontSize: 14, fontWeight: "600" },
});
