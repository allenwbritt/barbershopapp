import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, TextInput, TouchableOpacity, Modal, Alert, ScrollView } from "react-native";
import { AdminShell, Table } from "../../src/AdminShell";
import { api } from "../../src/api";
import { colors, typography, spacing, radius, formatCents } from "../../src/theme";

type Service = { id: string; name: string; duration_min: number; price_cents: number; description: string; icon: string };

const empty: Partial<Service> = { name: "", duration_min: 45, price_cents: 5500, description: "", icon: "scissors" };

export default function AdminServices() {
  const [rows, setRows] = useState<Service[]>([]);
  const [editing, setEditing] = useState<Partial<Service> | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [priceUSD, setPriceUSD] = useState("");

  const load = useCallback(async () => {
    const res = await api.get("/services");
    setRows(res.data);
  }, []);

  useEffect(() => { load(); }, [load]);

  const openEdit = (s: Partial<Service>, n: boolean) => {
    setEditing(s);
    setIsNew(n);
    setPriceUSD(s.price_cents != null ? ((s.price_cents || 0) / 100).toFixed(2) : "");
  };

  const save = async () => {
    if (!editing?.name) {
      Alert.alert("Required", "Name is required");
      return;
    }
    const price_cents = Math.round(parseFloat(priceUSD || "0") * 100);
    const payload = { ...editing, price_cents };
    try {
      if (isNew) await api.post("/admin/services", payload);
      else await api.patch(`/admin/services/${editing.id}`, payload);
      setEditing(null);
      await load();
    } catch (e: any) {
      Alert.alert("Error", e?.response?.data?.detail || "Failed");
    }
  };

  const remove = (id: string) => {
    Alert.alert("Delete service?", "This cannot be undone.", [
      { text: "Cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try { await api.delete(`/admin/services/${id}`); await load(); } catch (e: any) { Alert.alert("Error", e?.response?.data?.detail || "Failed"); }
        },
      },
    ]);
  };

  return (
    <AdminShell title="Services">
      <View style={{ flexDirection: "row", justifyContent: "flex-end", marginBottom: spacing.md }}>
        <TouchableOpacity style={styles.btnGold} onPress={() => openEdit({ ...empty }, true)} testID="add-service-btn">
          <Text style={styles.btnGoldText}>+ Add service</Text>
        </TouchableOpacity>
      </View>

      <Table
        testID="services-table"
        columns={[
          { key: "name", label: "Name" },
          { key: "duration_min", label: "Duration (min)" },
          { key: "price_cents", label: "Price", render: (r) => <Text style={styles.cell}>{formatCents(r.price_cents)}</Text> },
          { key: "description", label: "Description" },
          {
            key: "actions",
            label: "",
            width: 200,
            render: (r) => (
              <View style={{ flexDirection: "row", gap: 6 }}>
                <TouchableOpacity style={styles.btnSm} onPress={() => openEdit(r, false)} testID={`edit-service-${r.id}`}>
                  <Text style={styles.btnSmText}>Edit</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.btnSm, styles.btnDanger]} onPress={() => remove(r.id)} testID={`delete-service-${r.id}`}>
                  <Text style={[styles.btnSmText, { color: colors.error }]}>Delete</Text>
                </TouchableOpacity>
              </View>
            ),
          },
        ]}
        rows={rows}
      />

      <Modal visible={!!editing} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
        <View style={styles.modalRoot}>
          <View style={styles.modalCard}>
            <ScrollView>
              <Text style={styles.modalTitle}>{isNew ? "Add service" : "Edit service"}</Text>

              <View style={{ marginTop: spacing.md }}>
                <Text style={styles.fieldLabel}>Name</Text>
                <TextInput style={styles.input} value={editing?.name || ""} onChangeText={(v) => setEditing({ ...editing!, name: v })} placeholder="Signature Cut" placeholderTextColor={colors.textTertiary} testID="service-name-input" />
              </View>
              <View style={{ flexDirection: "row", gap: 10, marginTop: spacing.md }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Duration (min)</Text>
                  <TextInput style={styles.input} value={String(editing?.duration_min ?? "")} onChangeText={(v) => setEditing({ ...editing!, duration_min: parseInt(v) || 0 })} keyboardType="number-pad" placeholderTextColor={colors.textTertiary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Price (USD)</Text>
                  <TextInput style={styles.input} value={priceUSD} onChangeText={setPriceUSD} placeholder="55.00" keyboardType="decimal-pad" placeholderTextColor={colors.textTertiary} testID="service-price-input" />
                </View>
              </View>
              <View style={{ marginTop: spacing.md }}>
                <Text style={styles.fieldLabel}>Description</Text>
                <TextInput style={[styles.input, { height: 80 }]} multiline value={editing?.description || ""} onChangeText={(v) => setEditing({ ...editing!, description: v })} placeholderTextColor={colors.textTertiary} />
              </View>

              <View style={{ flexDirection: "row", gap: 10, marginTop: spacing.lg }}>
                <TouchableOpacity style={[styles.btn, { flex: 1 }]} onPress={() => setEditing(null)}>
                  <Text style={styles.btnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.btnGold, { flex: 1 }]} onPress={save} testID="save-service-btn">
                  <Text style={styles.btnGoldText}>Save</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  cell: { color: colors.text, fontSize: 13 },
  btn: { backgroundColor: colors.bgFloating, borderWidth: 1, borderColor: colors.border, paddingVertical: 10, borderRadius: radius.md, alignItems: "center" },
  btnText: { color: colors.text, fontSize: 13, fontWeight: "600" },
  btnSm: { paddingHorizontal: 10, paddingVertical: 6, backgroundColor: colors.bgFloating, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  btnSmText: { color: colors.text, fontSize: 11, fontWeight: "700" },
  btnDanger: { borderColor: "rgba(255,69,58,0.4)" },
  btnGold: { backgroundColor: colors.gold, paddingHorizontal: 16, paddingVertical: 10, borderRadius: radius.md, alignItems: "center" },
  btnGoldText: { color: "#000", fontSize: 13, fontWeight: "700" },
  modalRoot: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", alignItems: "center", justifyContent: "center", padding: spacing.lg },
  modalCard: { width: "100%", maxWidth: 500, maxHeight: "90%", backgroundColor: colors.bgElevated, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg },
  modalTitle: { ...typography.h3 },
  fieldLabel: { ...typography.overline, marginBottom: 6 },
  input: { backgroundColor: colors.bgFloating, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, paddingVertical: 10, color: colors.text, fontSize: 14 },
});
