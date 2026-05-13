import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { AdminShell, Table } from "../../src/AdminShell";
import { api } from "../../src/api";
import { colors, formatCents } from "../../src/theme";

type Tx = {
  id: string;
  user_email: string | null;
  user_name: string | null;
  type: string;
  amount_cents: number;
  bonus_cents: number;
  status: string;
  description?: string;
  created_at: string;
};

export default function AdminWalletActivity() {
  const [rows, setRows] = useState<Tx[]>([]);
  useEffect(() => { api.get("/admin/transactions").then((r) => setRows(r.data)); }, []);

  return (
    <AdminShell title="Wallet activity">
      <Table
        testID="transactions-table"
        columns={[
          { key: "created_at", label: "When", render: (r) => <Text style={styles.cell}>{new Date(r.created_at).toLocaleString()}</Text> },
          { key: "user_email", label: "Customer", render: (r) => <Text style={styles.cell}>{r.user_name || r.user_email || "—"}</Text> },
          { key: "type", label: "Type", render: (r) => <Text style={styles.cell}>{r.type.replace("_", " ")}</Text> },
          { key: "amount_cents", label: "Amount", render: (r) => <Text style={[styles.cell, { color: r.amount_cents < 0 ? colors.error : colors.success, fontWeight: "700" }]}>{formatCents(r.amount_cents)}</Text> },
          { key: "bonus_cents", label: "Bonus", render: (r) => <Text style={styles.cell}>{r.bonus_cents ? formatCents(r.bonus_cents) : "—"}</Text> },
          { key: "status", label: "Status" },
        ]}
        rows={rows}
      />
    </AdminShell>
  );
}

const styles = StyleSheet.create({ cell: { color: colors.text, fontSize: 13 } });
