import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView } from "react-native";
import Svg, { Rect, Line, Text as SvgText } from "react-native-svg";
import { AdminShell, KpiCard } from "../../src/AdminShell";
import { api } from "../../src/api";
import { colors, typography, spacing, radius, formatCents } from "../../src/theme";

type Overview = {
  total_customers: number;
  active_members: number;
  today_bookings: number;
  today_revenue_cents: number;
  month_revenue_cents: number;
  wallet_float_cents: number;
  mrr_cents: number;
  tier_counts: Record<string, number>;
  revenue_7d: { date: string; revenue_cents: number }[];
};

export default function AdminOverview() {
  const [data, setData] = useState<Overview | null>(null);

  useEffect(() => {
    api.get("/admin/overview").then((r) => setData(r.data)).catch(() => {});
  }, []);

  return (
    <AdminShell title="Overview">
      <Text style={styles.h2}>Today at a glance</Text>
      <View style={styles.kpiGrid}>
        <KpiCard label="Customers" value={String(data?.total_customers ?? "—")} hint="Total accounts" testID="kpi-customers" />
        <KpiCard label="Active members" value={String(data?.active_members ?? "—")} hint="Across all tiers" testID="kpi-members" />
        <KpiCard label="Bookings today" value={String(data?.today_bookings ?? "—")} hint="Confirmed + checked in" testID="kpi-bookings" />
        <KpiCard label="Revenue today" value={formatCents(data?.today_revenue_cents ?? 0)} hint="Wallet top-ups" testID="kpi-revenue-today" />
      </View>

      <View style={[styles.kpiGrid, { marginTop: spacing.md }]}>
        <KpiCard label="MRR" value={formatCents(data?.mrr_cents ?? 0)} hint="Monthly recurring" testID="kpi-mrr" />
        <KpiCard label="This month revenue" value={formatCents(data?.month_revenue_cents ?? 0)} testID="kpi-revenue-month" />
        <KpiCard label="Wallet float" value={formatCents(data?.wallet_float_cents ?? 0)} hint="Customer balances" testID="kpi-float" />
        <KpiCard label="ARR (run-rate)" value={formatCents((data?.mrr_cents ?? 0) * 12)} hint="Membership × 12" testID="kpi-arr" />
      </View>

      <View style={styles.row}>
        <View style={[styles.panel, { flex: 2 }]}>
          <Text style={styles.panelTitle}>Revenue · last 7 days</Text>
          <RevenueChart data={data?.revenue_7d || []} />
        </View>
        <View style={[styles.panel, { flex: 1 }]}>
          <Text style={styles.panelTitle}>Membership tiers</Text>
          {data?.tier_counts && Object.keys(data.tier_counts).length ? (
            Object.entries(data.tier_counts).map(([tier, count]) => (
              <View key={tier} style={styles.tierRow}>
                <View style={[styles.tierDot, { backgroundColor: colors.gold }]} />
                <Text style={styles.tierName}>{tier}</Text>
                <Text style={styles.tierCount}>{count}</Text>
              </View>
            ))
          ) : (
            <Text style={styles.empty}>No active subscriptions yet.</Text>
          )}
        </View>
      </View>
    </AdminShell>
  );
}

function RevenueChart({ data }: { data: { date: string; revenue_cents: number }[] }) {
  const W = 560;
  const H = 180;
  const padding = 24;
  const innerW = W - padding * 2;
  const innerH = H - padding * 2;
  const max = Math.max(1, ...data.map((d) => d.revenue_cents));
  const barW = data.length ? innerW / data.length - 8 : 0;

  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
      <Line x1={padding} y1={H - padding} x2={W - padding} y2={H - padding} stroke="rgba(255,255,255,0.1)" />
      {data.map((d, i) => {
        const h = (d.revenue_cents / max) * innerH;
        const x = padding + i * (innerW / data.length) + 4;
        const y = H - padding - h;
        return (
          <React.Fragment key={i}>
            <Rect x={x} y={y} width={barW} height={Math.max(2, h)} fill={colors.gold} rx={3} />
            <SvgText x={x + barW / 2} y={H - padding + 14} fontSize={10} fill={colors.textSecondary} textAnchor="middle">
              {d.date}
            </SvgText>
          </React.Fragment>
        );
      })}
    </Svg>
  );
}

const styles = StyleSheet.create({
  h2: { ...typography.h3, marginBottom: spacing.md },
  kpiGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  row: { flexDirection: "row", gap: spacing.md, marginTop: spacing.lg, flexWrap: "wrap" },
  panel: {
    minWidth: 300,
    backgroundColor: colors.bgElevated,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  panelTitle: { ...typography.overline, marginBottom: spacing.md },
  tierRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  tierDot: { width: 8, height: 8, borderRadius: 4 },
  tierName: { flex: 1, color: colors.text, fontSize: 13, fontWeight: "600" },
  tierCount: { color: colors.gold, fontSize: 13, fontWeight: "700" },
  empty: { color: colors.textSecondary, fontSize: 12 },
});
