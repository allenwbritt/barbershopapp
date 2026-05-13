import { StyleSheet } from "react-native";

export const colors = {
  bg: "#050505",
  bgElevated: "#121212",
  bgFloating: "#1C1C1C",
  overlay: "rgba(0,0,0,0.6)",

  text: "#FFFFFF",
  textSecondary: "#8A8A8E",
  textTertiary: "#636366",
  textInverse: "#000000",

  gold: "#D4AF37",
  goldLight: "#FCF6BA",
  goldDark: "#B38728",
  goldBronze: "#BF953F",

  success: "#32D74B",
  warning: "#FFD60A",
  error: "#FF453A",

  border: "rgba(255,255,255,0.08)",
  borderGold: "rgba(212,175,55,0.3)",
  radarActive: "rgba(212,175,55,0.2)",
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
};

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 999,
};

export const fonts = {
  heading: "System",
  body: "System",
  mono: "Menlo",
};

export const typography = StyleSheet.create({
  h1: { fontSize: 38, fontWeight: "700", color: colors.text, letterSpacing: -1.2, lineHeight: 42 },
  h2: { fontSize: 28, fontWeight: "600", color: colors.text, letterSpacing: -0.6 },
  h3: { fontSize: 20, fontWeight: "600", color: colors.text, letterSpacing: -0.3 },
  h4: { fontSize: 17, fontWeight: "600", color: colors.text },
  body: { fontSize: 15, fontWeight: "400", color: colors.text, lineHeight: 22 },
  small: { fontSize: 13, color: colors.textSecondary },
  overline: {
    fontSize: 10,
    color: colors.textSecondary,
    letterSpacing: 2,
    textTransform: "uppercase",
    fontWeight: "700",
  },
  money: { fontSize: 56, fontWeight: "700", color: colors.text, letterSpacing: -2 },
});

export const formatCents = (cents: number) => {
  const dollars = (Math.abs(cents) / 100).toFixed(2);
  return `${cents < 0 ? "-" : ""}$${dollars}`;
};
