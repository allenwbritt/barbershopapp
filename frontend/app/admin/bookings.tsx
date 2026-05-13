import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Alert } from "react-native";
import { AdminShell, Table } from "../../src/AdminShell";
import { api } from "../../src/api";
import { colors, typography, spacing, radius, formatCents } from "../../src/theme";

type Booking = {
  id: string;
  service_name: string;
  barber_name: string;
  slot: string;
  status: string;
  price_cents: number;
  user_id: string;
};

const FILTERS = ["all", "confirmed", "checked_in", "completed", "cancelled"];

export default function AdminBookings() {
  const [filter, setFilter] = useState("all");
  const [rows, setRows] = useState<Booking[]>([]);

  const load = useCallback(async () => {
    const params = filter === "all" ? {} : { status: filter };
    const res = await api.get("/admin/bookings", { params });
    setRows(res.data);
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  const action = async (id: string, status: string) => {
    Alert.alert("Confirm", `Set this booking to ${status}?`, [
      { text: "Cancel" },
      {
        text: "Yes",
        onPress: async () => {
          try {
            await api.patch(`/admin/bookings/${id}`, { status });
            load();
          } catch (e: any) {
            Alert.alert("Error", e?.response?.data?.detail || "Failed");
          }
        },
      },
    ]);
  };

  return (
    <AdminShell title="Bookings">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: spacing.md }}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {FILTERS.map((f) => (
            <TouchableOpacity
              key={f}
              style={[styles.chip, filter === f && styles.chipActive]}
              onPress={() => setFilter(f)}
              testID={`filter-${f}`}
            >
              <Text style={[styles.chipText, filter === f && { color: "#000" }]}>{f.replace("_", " ")}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      <Table
        testID="bookings-table"
        columns={[
          { key: "slot", label: "When", render: (r) => <Text style={styles.cell}>{new Date(r.slot).toLocaleString()}</Text> },
          { key: "service_name", label: "Service" },
          { key: "barber_name", label: "Barber" },
          { key: "price_cents", label: "Price", render: (r) => <Text style={styles.cell}>{formatCents(r.price_cents)}</Text> },
          { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
          {
            key: "actions",
            label: "",
            width: 200,
            render: (r) => (
              <View style={{ flexDirection: "row", gap: 6 }}>
                {r.status === "confirmed" && (
                  <>
                    <TouchableOpacity style={styles.btnSm} onPress={() => action(r.id, "checked_in")} testID={`btn-checkin-${r.id}`}>
                      <Text style={styles.btnSmText}>Check in</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.btnSm, styles.btnDanger]} onPress={() => action(r.id, "cancelled")} testID={`btn-cancel-${r.id}`}>
                      <Text style={[styles.btnSmText, { color: colors.error }]}>Cancel</Text>
                    </TouchableOpacity>
                  </>
                )}
                {r.status === "checked_in" && (
                  <TouchableOpacity style={styles.btnSm} onPress={() => action(r.id, "completed")} testID={`btn-complete-${r.id}`}>
                    <Text style={styles.btnSmText}>Complete</Text>
                  </TouchableOpacity>
                )}
              </View>
            ),
          },
        ]}
        rows={rows}
      />
    </AdminShell>
  );
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, string> = {
    confirmed: colors.gold,
    checked_in: colors.success,
    completed: colors.textSecondary,
    cancelled: colors.error,
  };
  return (
    <View style={[styles.pill, { borderColor: map[status] || colors.border }]}>
      <Text style={[styles.pillText, { color: map[status] || colors.textSecondary }]}>{status.replace("_", " ")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cell: { color: colors.text, fontSize: 13 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: colors.bgElevated,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.gold, borderColor: colors.gold },
  chipText: { color: colors.text, fontSize: 12, fontWeight: "600", textTransform: "capitalize" },
  btnSm: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: colors.bgFloating,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  btnSmText: { color: colors.text, fontSize: 11, fontWeight: "700" },
  btnDanger: { borderColor: "rgba(255,69,58,0.4)" },
  pill: { borderWidth: 1, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4, alignSelf: "flex-start" },
  pillText: { fontSize: 10, fontWeight: "700", letterSpacing: 1, textTransform: "uppercase" },
});
