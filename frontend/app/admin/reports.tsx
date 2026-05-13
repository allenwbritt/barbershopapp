import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import Svg, { Path, Line, Circle, Text as SvgText, Rect } from "react-native-svg";
import { AdminShell, Table } from "../../src/AdminShell";
import { api } from "../../src/api";
import { colors, typography, spacing, radius, formatCents } from "../../src/theme";

type Reports = {
  revenue_30d: { date: string; revenue_cents: number }[];
  bookings_30d: { date: string; count: number }[];
  top_barbers: { barber_id: string; name: string; count: number; revenue: number }[];
  tier_breakdown: { tier: string; count: number }[];
};

export default function AdminReports() {
  const [data, setData] = useState<Reports | null>(null);
  useEffect(() => { api.get("/admin/reports").then((r) => setData(r.data)); }, []);

  return (
    <AdminShell title="Reports">
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Revenue · last 30 days</Text>
        <LineChart points={(data?.revenue_30d || []).map((d) => ({ x: d.date, y: d.revenue_cents }))} />
      </View>

      <View style={[styles.panel, { marginTop: spacing.md }]}>
        <Text style={styles.panelTitle}>Bookings · last 30 days</Text>
        <BarChart points={(data?.bookings_30d || []).map((d) => ({ x: d.date, y: d.count }))} />
      </View>

      <Text style={[typography.h3, { marginTop: spacing.lg, marginBottom: spacing.md }]}>Top barbers</Text>
      <Table
        testID="top-barbers-table"
        columns={[
          { key: "name", label: "Barber" },
          { key: "count", label: "Bookings" },
          { key: "revenue", label: "Service revenue (booked)", render: (r) => <Text style={{ color: colors.gold, fontWeight: "700" }}>{formatCents(r.revenue)}</Text> },
        ]}
        rows={data?.top_barbers || []}
      />
    </AdminShell>
  );
}

function LineChart({ points }: { points: { x: string; y: number }[] }) {
  const W = 800;
  const H = 220;
  const padding = 32;
  const innerW = W - padding * 2;
  const innerH = H - padding * 2;
  if (!points.length) return <Text style={styles.empty}>No data</Text>;
  const max = Math.max(1, ...points.map((p) => p.y));
  const stepX = innerW / Math.max(1, points.length - 1);
  const d = points.map((p, i) => {
    const x = padding + i * stepX;
    const y = H - padding - (p.y / max) * innerH;
    return `${i === 0 ? "M" : "L"} ${x} ${y}`;
  }).join(" ");

  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
      <Line x1={padding} y1={H - padding} x2={W - padding} y2={H - padding} stroke="rgba(255,255,255,0.1)" />
      <Path d={d} stroke={colors.gold} strokeWidth={2} fill="none" />
      {points.map((p, i) => {
        const x = padding + i * stepX;
        const y = H - padding - (p.y / max) * innerH;
        return <Circle key={i} cx={x} cy={y} r={2.5} fill={colors.gold} />;
      })}
      {points.filter((_, i) => i % 5 === 0).map((p, i) => (
        <SvgText key={`l-${i}`} x={padding + i * 5 * stepX} y={H - 8} fontSize={10} fill={colors.textSecondary} textAnchor="middle">{p.x}</SvgText>
      ))}
    </Svg>
  );
}

function BarChart({ points }: { points: { x: string; y: number }[] }) {
  const W = 800;
  const H = 220;
  const padding = 32;
  const innerW = W - padding * 2;
  const innerH = H - padding * 2;
  if (!points.length) return <Text style={styles.empty}>No data</Text>;
  const max = Math.max(1, ...points.map((p) => p.y));
  const barW = innerW / points.length - 2;

  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
      <Line x1={padding} y1={H - padding} x2={W - padding} y2={H - padding} stroke="rgba(255,255,255,0.1)" />
      {points.map((p, i) => {
        const x = padding + i * (innerW / points.length) + 1;
        const h = (p.y / max) * innerH;
        return <Rect key={i} x={x} y={H - padding - h} width={barW} height={Math.max(1, h)} fill={colors.gold} rx={2} />;
      })}
      {points.filter((_, i) => i % 5 === 0).map((p, i) => (
        <SvgText key={`l-${i}`} x={padding + i * 5 * (innerW / points.length)} y={H - 8} fontSize={10} fill={colors.textSecondary}>{p.x}</SvgText>
      ))}
    </Svg>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.bgElevated, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  panelTitle: { ...typography.overline, marginBottom: spacing.sm },
  empty: { color: colors.textSecondary, padding: spacing.md, textAlign: "center" },
});
