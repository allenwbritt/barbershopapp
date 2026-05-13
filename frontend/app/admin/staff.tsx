import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, TextInput, TouchableOpacity, Alert } from "react-native";
import { AdminShell, Table } from "../../src/AdminShell";
import { api } from "../../src/api";
import { colors, typography, spacing, radius } from "../../src/theme";

type Staff = { id: string; email: string; name: string; role: string };

const ROLES = ["customer", "barber", "manager", "admin"] as const;

export default function AdminStaff() {
  const [rows, setRows] = useState<Staff[]>([]);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await api.get("/admin/staff");
    setRows(res.data);
  }, []);

  useEffect(() => { load(); }, [load]);

  const promote = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      Alert.alert("Invalid email", "Enter a valid email address");
      return;
    }
    setBusy(true);
    try {
      const found = await api.get("/admin/customers", { params: { q: email.trim().toLowerCase() } });
      const match = found.data.find((u: any) => u.email === email.trim().toLowerCase());
      if (!match) {
        Alert.alert("Not found", "That user hasn't signed up yet. Ask them to log in once, then promote.");
        setBusy(false);
        return;
      }
      await api.post(`/admin/users/${match.id}/role`, { role: "manager" });
      setEmail("");
      await load();
      Alert.alert("Done", `${match.email} is now a manager.`);
    } catch (e: any) {
      Alert.alert("Error", e?.response?.data?.detail || "Failed");
    } finally {
      setBusy(false);
    }
  };

  const setRole = async (id: string, role: string) => {
    Alert.alert("Change role?", `Set this user to "${role}"?`, [
      { text: "Cancel" },
      {
        text: "Confirm",
        onPress: async () => {
          try {
            await api.post(`/admin/users/${id}/role`, { role });
            await load();
          } catch (err: any) {
            Alert.alert("Error", err?.response?.data?.detail || "Failed");
          }
        },
      },
    ]);
  };

  return (
    <AdminShell title="Staff & roles">
      <View style={styles.card}>
        <Text style={typography.overline}>PROMOTE EXISTING USER</Text>
        <Text style={styles.help}>Enter the email of any signed-up user to make them a manager. Only admins and owners can grant admin/owner roles.</Text>
        <View style={styles.row}>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="email@example.com"
            placeholderTextColor={colors.textTertiary}
            autoCapitalize="none"
            style={styles.input}
            testID="promote-email-input"
          />
          <TouchableOpacity style={styles.btnGold} onPress={promote} disabled={busy} testID="promote-btn">
            <Text style={styles.btnGoldText}>{busy ? "..." : "Promote to manager"}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <Text style={[typography.h3, { marginTop: spacing.lg, marginBottom: spacing.md }]}>Current staff</Text>
      <Table
        testID="staff-table"
        columns={[
          { key: "name", label: "Name" },
          { key: "email", label: "Email" },
          { key: "role", label: "Role", render: (r) => <Text style={[styles.cell, { color: colors.gold, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1 }]}>{r.role}</Text> },
          {
            key: "actions",
            label: "Change role",
            width: 340,
            render: (r) => (
              <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                {ROLES.filter((rl) => rl !== r.role).map((rl) => (
                  <TouchableOpacity
                    key={rl}
                    style={styles.roleBtn}
                    onPress={() => setRole(r.id, rl)}
                    testID={`set-role-${r.id}-${rl}`}
                  >
                    <Text style={styles.roleBtnText}>{rl}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ),
          },
        ]}
        rows={rows}
      />
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.lg, maxWidth: 720 },
  help: { ...typography.small, marginTop: 6, marginBottom: spacing.md },
  row: { flexDirection: "row", gap: 10, alignItems: "center" },
  input: { flex: 1, backgroundColor: colors.bgFloating, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, paddingVertical: 10, color: colors.text, fontSize: 14 },
  btnGold: { backgroundColor: colors.gold, paddingHorizontal: 14, paddingVertical: 11, borderRadius: radius.md },
  btnGoldText: { color: "#000", fontSize: 13, fontWeight: "700" },
  cell: { color: colors.text, fontSize: 13 },
  roleBtn: { paddingHorizontal: 10, paddingVertical: 6, backgroundColor: colors.bgFloating, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  roleBtnText: { color: colors.text, fontSize: 11, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1 },
});
