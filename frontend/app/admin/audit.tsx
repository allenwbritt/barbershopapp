import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { AdminShell, Table } from "../../src/AdminShell";
import { api } from "../../src/api";
import { colors } from "../../src/theme";

type Audit = {
  id: string;
  admin_email: string;
  action: string;
  target_type: string;
  target_id: string;
  details: any;
  created_at: string;
};

const ACTION_COLOR: Record<string, string> = {
  "wallet.adjust": colors.warning,
  "booking.update": colors.gold,
  "barber.create": colors.success,
  "barber.update": colors.gold,
  "barber.delete": colors.error,
  "service.create": colors.success,
  "service.update": colors.gold,
  "service.delete": colors.error,
  "role.change": colors.warning,
  "broadcast.send": colors.gold,
};

export default function AdminAudit() {
  const [rows, setRows] = useState<Audit[]>([]);
  useEffect(() => { api.get("/admin/audit").then((r) => setRows(r.data)); }, []);

  return (
    <AdminShell title="Audit log">
      <Table
        testID="audit-table"
        columns={[
          { key: "created_at", label: "When", render: (r) => <Text style={styles.cell}>{new Date(r.created_at).toLocaleString()}</Text> },
          { key: "admin_email", label: "Admin" },
          {
            key: "action",
            label: "Action",
            render: (r) => (
              <Text style={{ color: ACTION_COLOR[r.action] || colors.text, fontSize: 12, fontWeight: "700", letterSpacing: 1, textTransform: "uppercase" }}>
                {r.action}
              </Text>
            ),
          },
          { key: "target_type", label: "Target" },
          {
            key: "details",
            label: "Details",
            render: (r) => (
              <Text style={[styles.cell, { fontFamily: "Menlo" }]} numberOfLines={2}>
                {JSON.stringify(r.details)}
              </Text>
            ),
          },
        ]}
        rows={rows}
      />
    </AdminShell>
  );
}

const styles = StyleSheet.create({ cell: { color: colors.text, fontSize: 12 } });
