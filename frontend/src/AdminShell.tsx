import React from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, useWindowDimensions, Platform } from "react-native";
import { useRouter, usePathname } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "./AuthContext";
import { colors, typography, spacing, radius } from "./theme";

const NAV: { label: string; icon: any; path: string; key: string }[] = [
  { label: "Overview", icon: "speedometer-outline", path: "/admin", key: "overview" },
  { label: "Bookings", icon: "calendar-outline", path: "/admin/bookings", key: "bookings" },
  { label: "Check-in scanner", icon: "qr-code-outline", path: "/admin/scan", key: "scan" },
  { label: "Customers", icon: "people-outline", path: "/admin/customers", key: "customers" },
  { label: "Barbers", icon: "cut-outline", path: "/admin/barbers", key: "barbers" },
  { label: "Services", icon: "pricetag-outline", path: "/admin/services", key: "services" },
  { label: "Memberships", icon: "ribbon-outline", path: "/admin/memberships", key: "memberships" },
  { label: "Wallet activity", icon: "swap-horizontal-outline", path: "/admin/wallet-activity", key: "wallet" },
  { label: "Broadcast", icon: "megaphone-outline", path: "/admin/broadcast", key: "broadcast" },
  { label: "Reports", icon: "bar-chart-outline", path: "/admin/reports", key: "reports" },
  { label: "Staff & roles", icon: "shield-checkmark-outline", path: "/admin/staff", key: "staff" },
  { label: "Audit log", icon: "document-text-outline", path: "/admin/audit", key: "audit" },
];

export function AdminShell({ title, children }: { title: string; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, loading, signOut } = useAuth();
  const { width } = useWindowDimensions();
  const isWide = width >= 900;

  React.useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/admin/login");
      return;
    }
    if (!["admin", "owner", "manager"].includes(user.role)) {
      router.replace("/admin/login");
    }
  }, [user, loading, router]);

  if (loading || !user || !["admin", "owner", "manager"].includes(user.role)) {
    return (
      <View style={styles.gate}>
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }

  const Sidebar = (
    <View style={[styles.sidebar, !isWide && styles.sidebarMobile]}>
      <View style={styles.brandRow}>
        <View style={styles.brandMark}>
          <Text style={styles.brandMarkText}>B</Text>
        </View>
        <View>
          <Text style={styles.brandTitle}>Barbershop Inc.</Text>
          <Text style={styles.brandSub}>Operator console</Text>
        </View>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: spacing.md }}>
        {NAV.map((item) => {
          const active = pathname === item.path || (item.path !== "/admin" && pathname?.startsWith(item.path));
          return (
            <TouchableOpacity
              key={item.key}
              style={[styles.navItem, active && styles.navItemActive]}
              onPress={() => router.push(item.path as any)}
              testID={`admin-side-${item.key}`}
            >
              <Ionicons name={item.icon} size={18} color={active ? colors.gold : colors.textSecondary} />
              <Text style={[styles.navLabel, active && { color: colors.gold }]}>{item.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={styles.adminFooter}>
        <View style={{ flex: 1 }}>
          <Text style={styles.adminName}>{user.name}</Text>
          <Text style={styles.adminEmail} numberOfLines={1}>{user.email}</Text>
          <Text style={styles.adminRole}>{(user.role || "").toUpperCase()}</Text>
        </View>
        <TouchableOpacity onPress={signOut} hitSlop={12} testID="admin-sign-out">
          <Ionicons name="log-out-outline" size={18} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      {isWide && Sidebar}
      <View style={styles.main}>
        <View style={styles.topbar}>
          {!isWide && (
            <TouchableOpacity onPress={() => router.push("/admin")} hitSlop={10}>
              <Ionicons name="menu" size={22} color={colors.text} />
            </TouchableOpacity>
          )}
          <Text style={styles.pageTitle}>{title}</Text>
          <View style={styles.userPill}>
            <View style={[styles.userDot, { backgroundColor: colors.gold }]} />
            <Text style={styles.userPillText}>{user.email}</Text>
          </View>
        </View>
        {!isWide && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.mobileNav}>
            {NAV.map((item) => {
              const active = pathname === item.path;
              return (
                <TouchableOpacity
                  key={item.key}
                  style={[styles.mobileChip, active && styles.mobileChipActive]}
                  onPress={() => router.push(item.path as any)}
                  testID={`admin-mobnav-${item.key}`}
                >
                  <Text style={[styles.mobileChipText, active && { color: "#000" }]}>{item.label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: 40 }}
        >
          {children}
        </ScrollView>
      </View>
    </View>
  );
}

export function KpiCard({ label, value, hint, testID }: { label: string; value: string; hint?: string; testID?: string }) {
  return (
    <View style={styles.kpi} testID={testID}>
      <Text style={styles.kpiLabel}>{label}</Text>
      <Text style={styles.kpiValue}>{value}</Text>
      {hint ? <Text style={styles.kpiHint}>{hint}</Text> : null}
    </View>
  );
}

export function Table({ columns, rows, testID }: {
  columns: { key: string; label: string; width?: number; render?: (row: any) => React.ReactNode }[];
  rows: any[];
  testID?: string;
}) {
  return (
    <View style={styles.table} testID={testID}>
      <View style={styles.tableHead}>
        {columns.map((c) => (
          <Text key={c.key} style={[styles.th, c.width ? { width: c.width } : { flex: 1 }]}>
            {c.label}
          </Text>
        ))}
      </View>
      {rows.length === 0 ? (
        <Text style={styles.empty}>No records found.</Text>
      ) : (
        rows.map((row, idx) => (
          <View key={row.id || idx} style={styles.tr}>
            {columns.map((c) => (
              <View key={c.key} style={[c.width ? { width: c.width } : { flex: 1 }]}>
                {c.render ? c.render(row) : <Text style={styles.td}>{String(row[c.key] ?? "—")}</Text>}
              </View>
            ))}
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, flexDirection: "row" },
  gate: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  sidebar: {
    width: 240,
    backgroundColor: "#0a0a0a",
    borderRightWidth: 1,
    borderRightColor: colors.border,
    paddingTop: spacing.lg,
  },
  sidebarMobile: { display: "none" },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: spacing.md, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  brandMark: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: colors.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  brandMarkText: { color: "#000", fontWeight: "800", fontSize: 16 },
  brandTitle: { color: colors.text, fontSize: 13, fontWeight: "700" },
  brandSub: { color: colors.textSecondary, fontSize: 10, letterSpacing: 1, textTransform: "uppercase", marginTop: 2 },
  navItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    marginHorizontal: 8,
    borderRadius: radius.md,
  },
  navItemActive: { backgroundColor: "rgba(212,175,55,0.08)" },
  navLabel: { color: colors.textSecondary, fontSize: 13, fontWeight: "600" },
  adminFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  adminName: { color: colors.text, fontSize: 12, fontWeight: "700" },
  adminEmail: { color: colors.textSecondary, fontSize: 10, marginTop: 2 },
  adminRole: { color: colors.gold, fontSize: 9, letterSpacing: 1, marginTop: 2, fontWeight: "700" },
  main: { flex: 1, backgroundColor: colors.bg },
  topbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: "#080808",
    gap: 12,
  },
  pageTitle: { color: colors.text, fontSize: 18, fontWeight: "700", flex: 1 },
  userPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.bgElevated,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
  },
  userDot: { width: 6, height: 6, borderRadius: 3 },
  userPillText: { color: colors.textSecondary, fontSize: 11, fontWeight: "600" },
  mobileNav: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  mobileChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: colors.bgElevated,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 6,
  },
  mobileChipActive: { backgroundColor: colors.gold, borderColor: colors.gold },
  mobileChipText: { color: colors.text, fontSize: 12, fontWeight: "600" },
  kpi: {
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    minWidth: 180,
    flex: 1,
  },
  kpiLabel: { ...typography.overline, marginBottom: 8 },
  kpiValue: { color: colors.text, fontSize: 26, fontWeight: "700", letterSpacing: -0.5 },
  kpiHint: { ...typography.small, marginTop: 4 },
  table: { backgroundColor: colors.bgElevated, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  tableHead: { flexDirection: "row", paddingHorizontal: spacing.md, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: "#0a0a0a" },
  th: { color: colors.textSecondary, fontSize: 11, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1 },
  tr: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.md, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  td: { color: colors.text, fontSize: 13 },
  empty: { color: colors.textSecondary, fontSize: 13, padding: spacing.lg, textAlign: "center" },
});

export const adminStyles = styles;
