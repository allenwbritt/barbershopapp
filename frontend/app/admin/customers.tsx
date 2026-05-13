import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, TextInput, TouchableOpacity, Modal, Alert, ActivityIndicator } from "react-native";
import { AdminShell, Table } from "../../src/AdminShell";
import { api } from "../../src/api";
import { colors, typography, spacing, radius, formatCents } from "../../src/theme";

type Customer = {
  id: string;
  email: string;
  name: string;
  wallet_balance_cents: number;
  membership_tier: string | null;
  loyalty_points: number;
  visits: number;
};

export default function AdminCustomers() {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Customer[]>([]);
  const [selected, setSelected] = useState<Customer | null>(null);
  const [adjustDelta, setAdjustDelta] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await api.get("/admin/customers", { params: q ? { q } : {} });
    setRows(res.data);
  }, [q]);

  useEffect(() => { load(); }, [load]);

  const adjust = async () => {
    if (!selected) return;
    const delta = Math.round(parseFloat(adjustDelta) * 100);
    if (Number.isNaN(delta) || delta === 0) {
      Alert.alert("Invalid", "Enter a non-zero dollar amount (negative to debit).");
      return;
    }
    if (!adjustReason.trim()) {
      Alert.alert("Reason required", "Audit log requires a reason.");
      return;
    }
    setBusy(true);
    try {
      await api.post(`/admin/customers/${selected.id}/wallet-adjust`, {
        delta_cents: delta,
        reason: adjustReason.trim(),
      });
      Alert.alert("Done", "Wallet adjusted.");
      setSelected(null);
      setAdjustDelta("");
      setAdjustReason("");
      await load();
    } catch (e: any) {
      Alert.alert("Error", e?.response?.data?.detail || "Failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminShell title="Customers">
      <View style={styles.searchRow}>
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search email or name…"
          placeholderTextColor={colors.textTertiary}
          style={styles.search}
          testID="customer-search"
        />
      </View>

      <Table
        testID="customers-table"
        columns={[
          { key: "name", label: "Name" },
          { key: "email", label: "Email" },
          {
            key: "wallet_balance_cents",
            label: "Wallet",
            render: (r) => <Text style={styles.cell}>{formatCents(r.wallet_balance_cents)}</Text>,
          },
          {
            key: "membership_tier",
            label: "Tier",
            render: (r) => <Text style={[styles.cell, { color: r.membership_tier ? colors.gold : colors.textSecondary }]}>{r.membership_tier || "—"}</Text>,
          },
          { key: "visits", label: "Visits" },
          { key: "loyalty_points", label: "Points" },
          {
            key: "actions",
            label: "",
            width: 120,
            render: (r) => (
              <TouchableOpacity style={styles.btn} onPress={() => setSelected(r)} testID={`adjust-wallet-${r.id}`}>
                <Text style={styles.btnText}>Adjust wallet</Text>
              </TouchableOpacity>
            ),
          },
        ]}
        rows={rows}
      />

      <Modal visible={!!selected} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <View style={styles.modalRoot}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Adjust wallet</Text>
            <Text style={styles.modalSub}>{selected?.name} · {selected?.email}</Text>
            <Text style={styles.modalSub}>Current balance: <Text style={{ color: colors.gold }}>{formatCents(selected?.wallet_balance_cents || 0)}</Text></Text>

            <Text style={styles.label}>Amount in USD (negative to debit)</Text>
            <TextInput
              value={adjustDelta}
              onChangeText={setAdjustDelta}
              placeholder="25.00 or -10.00"
              placeholderTextColor={colors.textTertiary}
              keyboardType="numbers-and-punctuation"
              style={styles.input}
              testID="adjust-amount-input"
            />

            <Text style={styles.label}>Reason (audit log)</Text>
            <TextInput
              value={adjustReason}
              onChangeText={setAdjustReason}
              placeholder="Refund for cancelled appointment"
              placeholderTextColor={colors.textTertiary}
              style={styles.input}
              testID="adjust-reason-input"
            />

            <View style={{ flexDirection: "row", gap: 10, marginTop: spacing.md }}>
              <TouchableOpacity style={[styles.btn, { flex: 1, borderColor: colors.border }]} onPress={() => setSelected(null)}>
                <Text style={styles.btnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.btnGold, { flex: 1 }]} onPress={adjust} disabled={busy} testID="adjust-submit">
                {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.btnGoldText}>Apply</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  searchRow: { marginBottom: spacing.md },
  search: {
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    color: colors.text,
    fontSize: 14,
  },
  cell: { color: colors.text, fontSize: 13 },
  btn: {
    backgroundColor: colors.bgFloating,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.md,
    alignItems: "center",
  },
  btnText: { color: colors.text, fontSize: 12, fontWeight: "600" },
  btnGold: { backgroundColor: colors.gold, paddingVertical: 10, borderRadius: radius.md, alignItems: "center" },
  btnGoldText: { color: "#000", fontSize: 13, fontWeight: "700" },
  modalRoot: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", alignItems: "center", justifyContent: "center", padding: spacing.lg },
  modalCard: {
    width: "100%",
    maxWidth: 460,
    backgroundColor: colors.bgElevated,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  modalTitle: { ...typography.h3, marginBottom: 4 },
  modalSub: { ...typography.small, marginTop: 4 },
  label: { ...typography.overline, marginTop: spacing.md, marginBottom: 6 },
  input: {
    backgroundColor: colors.bgFloating,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    color: colors.text,
    fontSize: 14,
  },
});
