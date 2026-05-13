import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { AdminShell, Table, KpiCard } from "../../src/AdminShell";
import { api } from "../../src/api";
import { colors, spacing, formatCents } from "../../src/theme";

const TIER_PRICES: Record<string, number> = {
  "Gentleman": 4900,
  "Executive": 9900,
  "Black Tie": 19900,
  "Founders Club": 49900,
};

export default function AdminMemberships() {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => { api.get("/admin/memberships").then((r) => setRows(r.data)); }, []);

  const mrr = rows.reduce((sum, u) => sum + (TIER_PRICES[u.membership_tier] || 0), 0);
  const tierCounts: Record<string, number> = {};
  rows.forEach((u) => { tierCounts[u.membership_tier] = (tierCounts[u.membership_tier] || 0) + 1; });

  return (
    <AdminShell title="Memberships">
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md, marginBottom: spacing.lg }}>
        <KpiCard label="Active members" value={String(rows.length)} testID="kpi-members-count" />
        <KpiCard label="MRR" value={formatCents(mrr)} testID="kpi-mrr-detail" />
        <KpiCard label="ARR (run-rate)" value={formatCents(mrr * 12)} testID="kpi-arr-detail" />
        <KpiCard label="Avg ARPU" value={formatCents(rows.length ? Math.round(mrr / rows.length) : 0)} testID="kpi-arpu" />
      </View>

      {Object.entries(tierCounts).length > 0 && (
        <View style={styles.tierGrid}>
          {Object.entries(tierCounts).map(([tier, c]) => (
            <View key={tier} style={styles.tierCard}>
              <Text style={styles.tierName}>{tier}</Text>
              <Text style={styles.tierCount}>{c}</Text>
              <Text style={styles.tierMrr}>{formatCents((TIER_PRICES[tier] || 0) * c)}/mo</Text>
            </View>
          ))}
        </View>
      )}

      <Table
        testID="memberships-table"
        columns={[
          { key: "name", label: "Name" },
          { key: "email", label: "Email" },
          { key: "membership_tier", label: "Tier", render: (r) => <Text style={[styles.cell, { color: colors.gold, fontWeight: "700" }]}>{r.membership_tier}</Text> },
          { key: "visits", label: "Visits" },
          { key: "loyalty_points", label: "Points" },
        ]}
        rows={rows}
      />
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  cell: { color: colors.text, fontSize: 13 },
  tierGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md, marginBottom: spacing.lg },
  tierCard: { backgroundColor: colors.bgElevated, borderColor: colors.borderGold, borderWidth: 1, padding: spacing.md, borderRadius: 12, minWidth: 180, flex: 1 },
  tierName: { color: colors.gold, fontSize: 11, fontWeight: "700", letterSpacing: 1, textTransform: "uppercase" },
  tierCount: { color: colors.text, fontSize: 28, fontWeight: "700", marginTop: 6 },
  tierMrr: { color: colors.textSecondary, fontSize: 12, marginTop: 4 },
});
