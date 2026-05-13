import React, { useState } from "react";
import { View, Text, StyleSheet, TextInput, TouchableOpacity, Alert, ActivityIndicator } from "react-native";
import { AdminShell } from "../../src/AdminShell";
import { api } from "../../src/api";
import { colors, typography, spacing, radius } from "../../src/theme";

const AUDIENCES: { key: "all" | "members" | "non_members"; label: string }[] = [
  { key: "all", label: "All customers" },
  { key: "members", label: "Members only" },
  { key: "non_members", label: "Non-members" },
];

export default function AdminBroadcast() {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState<"all" | "members" | "non_members">("all");
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (!title.trim() || !body.trim()) {
      Alert.alert("Required", "Title and body are required.");
      return;
    }
    setBusy(true);
    try {
      const res = await api.post("/admin/broadcast", { title: title.trim(), body: body.trim(), audience });
      Alert.alert("Sent", `Delivered to ${res.data.recipients} customers.`);
      setTitle("");
      setBody("");
    } catch (e: any) {
      Alert.alert("Error", e?.response?.data?.detail || "Failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminShell title="Broadcast notification">
      <View style={styles.card}>
        <Text style={typography.overline}>AUDIENCE</Text>
        <View style={styles.audienceRow}>
          {AUDIENCES.map((a) => (
            <TouchableOpacity
              key={a.key}
              style={[styles.aud, audience === a.key && styles.audActive]}
              onPress={() => setAudience(a.key)}
              testID={`audience-${a.key}`}
            >
              <Text style={[styles.audText, audience === a.key && { color: "#000" }]}>{a.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={[typography.overline, { marginTop: spacing.lg }]}>TITLE</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="A note from your barbershop"
          placeholderTextColor={colors.textTertiary}
          style={styles.input}
          testID="broadcast-title-input"
        />

        <Text style={[typography.overline, { marginTop: spacing.md }]}>MESSAGE</Text>
        <TextInput
          value={body}
          onChangeText={setBody}
          placeholder="Tonight only — 20% bonus on $250 reloads."
          placeholderTextColor={colors.textTertiary}
          style={[styles.input, { height: 120 }]}
          multiline
          testID="broadcast-body-input"
        />

        <View style={styles.preview}>
          <Text style={styles.previewLabel}>PREVIEW</Text>
          <Text style={styles.previewTitle}>{title || "Title appears here"}</Text>
          <Text style={styles.previewBody}>{body || "Your message preview"}</Text>
        </View>

        <TouchableOpacity
          style={[styles.cta, busy && { opacity: 0.5 }]}
          onPress={send}
          disabled={busy}
          testID="broadcast-send-btn"
        >
          {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.ctaText}>Send notification</Text>}
        </TouchableOpacity>
      </View>
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.lg, maxWidth: 720 },
  audienceRow: { flexDirection: "row", gap: 8, marginTop: 8 },
  aud: { paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colors.bgFloating, borderRadius: radius.full, borderWidth: 1, borderColor: colors.border },
  audActive: { backgroundColor: colors.gold, borderColor: colors.gold },
  audText: { color: colors.text, fontSize: 12, fontWeight: "600" },
  input: { backgroundColor: colors.bgFloating, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, paddingVertical: 12, color: colors.text, fontSize: 14, marginTop: 8 },
  preview: { marginTop: spacing.lg, backgroundColor: "rgba(212,175,55,0.04)", borderColor: colors.borderGold, borderWidth: 1, padding: spacing.md, borderRadius: radius.md },
  previewLabel: { color: colors.gold, fontSize: 10, fontWeight: "700", letterSpacing: 2 },
  previewTitle: { color: colors.text, fontSize: 15, fontWeight: "700", marginTop: 6 },
  previewBody: { color: colors.textSecondary, fontSize: 13, marginTop: 2 },
  cta: { backgroundColor: colors.gold, paddingVertical: 14, borderRadius: radius.full, alignItems: "center", marginTop: spacing.lg },
  ctaText: { color: "#000", fontSize: 14, fontWeight: "700" },
});
