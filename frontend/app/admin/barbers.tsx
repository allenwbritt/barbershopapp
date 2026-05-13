import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, TextInput, TouchableOpacity, Modal, Alert, ScrollView } from "react-native";
import { AdminShell, Table } from "../../src/AdminShell";
import { api } from "../../src/api";
import { colors, typography, spacing, radius } from "../../src/theme";

type Barber = {
  id: string;
  name: string;
  title: string;
  specialties: string[];
  rating: number;
  years_exp: number;
  avatar_url: string;
  status: string;
  next_opening_min: number;
  accepting_walkins: boolean;
};

const STATUSES = ["available", "busy", "running_behind", "off"];

const empty: Partial<Barber> = {
  name: "", title: "Barber", specialties: [], rating: 4.8, years_exp: 1,
  avatar_url: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400",
  status: "available", next_opening_min: 0, accepting_walkins: true,
};

export default function AdminBarbers() {
  const [rows, setRows] = useState<Barber[]>([]);
  const [editing, setEditing] = useState<Partial<Barber> | null>(null);
  const [isNew, setIsNew] = useState(false);

  const load = useCallback(async () => {
    const res = await api.get("/barbers");
    setRows(res.data);
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    if (!editing?.name) {
      Alert.alert("Required", "Name is required");
      return;
    }
    try {
      if (isNew) {
        await api.post("/admin/barbers", editing);
      } else {
        await api.patch(`/admin/barbers/${editing.id}`, editing);
      }
      setEditing(null);
      await load();
    } catch (e: any) {
      Alert.alert("Error", e?.response?.data?.detail || "Failed");
    }
  };

  const remove = (id: string) => {
    Alert.alert("Delete barber?", "This cannot be undone.", [
      { text: "Cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await api.delete(`/admin/barbers/${id}`);
            await load();
          } catch (e: any) {
            Alert.alert("Error", e?.response?.data?.detail || "Failed");
          }
        },
      },
    ]);
  };

  return (
    <AdminShell title="Barbers">
      <View style={{ flexDirection: "row", justifyContent: "flex-end", marginBottom: spacing.md }}>
        <TouchableOpacity
          style={styles.btnGold}
          onPress={() => { setEditing({ ...empty }); setIsNew(true); }}
          testID="add-barber-btn"
        >
          <Text style={styles.btnGoldText}>+ Add barber</Text>
        </TouchableOpacity>
      </View>

      <Table
        testID="barbers-table"
        columns={[
          { key: "name", label: "Name" },
          { key: "title", label: "Title" },
          { key: "rating", label: "Rating" },
          { key: "status", label: "Status", render: (r) => <Text style={[styles.cell, { color: r.status === "available" ? colors.success : colors.warning }]}>{r.status.replace("_", " ")}</Text> },
          { key: "next_opening_min", label: "Next opening (min)" },
          {
            key: "actions",
            label: "",
            width: 200,
            render: (r) => (
              <View style={{ flexDirection: "row", gap: 6 }}>
                <TouchableOpacity style={styles.btnSm} onPress={() => { setEditing(r); setIsNew(false); }} testID={`edit-barber-${r.id}`}>
                  <Text style={styles.btnSmText}>Edit</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.btnSm, styles.btnDanger]} onPress={() => remove(r.id)} testID={`delete-barber-${r.id}`}>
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
              <Text style={styles.modalTitle}>{isNew ? "Add barber" : "Edit barber"}</Text>

              <Field label="Name">
                <TextInput style={styles.input} value={editing?.name || ""} onChangeText={(v) => setEditing({ ...editing!, name: v })} placeholder="Marcus Stone" placeholderTextColor={colors.textTertiary} testID="barber-name-input" />
              </Field>
              <Field label="Title">
                <TextInput style={styles.input} value={editing?.title || ""} onChangeText={(v) => setEditing({ ...editing!, title: v })} placeholder="Master Barber" placeholderTextColor={colors.textTertiary} />
              </Field>
              <Field label="Avatar URL">
                <TextInput style={styles.input} value={editing?.avatar_url || ""} onChangeText={(v) => setEditing({ ...editing!, avatar_url: v })} autoCapitalize="none" placeholderTextColor={colors.textTertiary} />
              </Field>
              <Field label="Specialties (comma separated)">
                <TextInput style={styles.input} value={(editing?.specialties || []).join(", ")} onChangeText={(v) => setEditing({ ...editing!, specialties: v.split(",").map(s => s.trim()).filter(Boolean) })} placeholderTextColor={colors.textTertiary} />
              </Field>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Field label="Rating">
                    <TextInput style={styles.input} value={String(editing?.rating ?? "")} onChangeText={(v) => setEditing({ ...editing!, rating: parseFloat(v) || 0 })} keyboardType="decimal-pad" placeholderTextColor={colors.textTertiary} />
                  </Field>
                </View>
                <View style={{ flex: 1 }}>
                  <Field label="Years exp.">
                    <TextInput style={styles.input} value={String(editing?.years_exp ?? "")} onChangeText={(v) => setEditing({ ...editing!, years_exp: parseInt(v) || 0 })} keyboardType="number-pad" placeholderTextColor={colors.textTertiary} />
                  </Field>
                </View>
              </View>
              <Field label="Status">
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {STATUSES.map((s) => (
                    <TouchableOpacity
                      key={s}
                      style={[styles.chip, editing?.status === s && styles.chipActive]}
                      onPress={() => setEditing({ ...editing!, status: s })}
                    >
                      <Text style={[styles.chipText, editing?.status === s && { color: "#000" }]}>{s.replace("_", " ")}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </Field>
              <Field label="Next opening (minutes)">
                <TextInput style={styles.input} value={String(editing?.next_opening_min ?? "")} onChangeText={(v) => setEditing({ ...editing!, next_opening_min: parseInt(v) || 0 })} keyboardType="number-pad" placeholderTextColor={colors.textTertiary} />
              </Field>
              <Field label="Accepting walk-ins">
                <TouchableOpacity
                  style={[styles.toggle, editing?.accepting_walkins && styles.toggleOn]}
                  onPress={() => setEditing({ ...editing!, accepting_walkins: !editing?.accepting_walkins })}
                >
                  <View style={[styles.knob, editing?.accepting_walkins && { left: 22 }]} />
                </TouchableOpacity>
              </Field>

              <View style={{ flexDirection: "row", gap: 10, marginTop: spacing.lg }}>
                <TouchableOpacity style={[styles.btn, { flex: 1 }]} onPress={() => setEditing(null)}>
                  <Text style={styles.btnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.btnGold, { flex: 1 }]} onPress={save} testID="save-barber-btn">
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

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: spacing.md }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
    </View>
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
  chip: { paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.bgFloating, borderRadius: radius.full, borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: colors.gold, borderColor: colors.gold },
  chipText: { color: colors.text, fontSize: 12, fontWeight: "600", textTransform: "capitalize" },
  toggle: { width: 44, height: 24, borderRadius: 12, backgroundColor: colors.bgFloating, borderWidth: 1, borderColor: colors.border, padding: 2 },
  toggleOn: { backgroundColor: "rgba(212,175,55,0.3)", borderColor: colors.gold },
  knob: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.text, position: "absolute", top: 2, left: 2 },
});
