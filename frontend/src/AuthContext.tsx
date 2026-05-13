import React, { createContext, useContext, useCallback, useEffect, useState } from "react";
import { api, tokenStore } from "./api";
import { usePushRegistration } from "./usePushRegistration";

export type User = {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  role: string;
  membership_tier: string | null;
  wallet_balance_cents: number;
  loyalty_points: number;
  visits: number;
  referral_code: string;
  preferred_barber_id: string | null;
  haircut_preference: string | null;
};

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  signIn: (token: string, user: User) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const { register } = usePushRegistration(false);

  const bootstrap = useCallback(async () => {
    try {
      const token = await tokenStore.get();
      if (!token) {
        setLoading(false);
        return;
      }
      const res = await api.get("/me");
      setUser(res.data);
    } catch {
      await tokenStore.clear();
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  // Once we have an authenticated user, attempt to register the push device.
  // Hook is silent + idempotent; safe on web (no-op) and on permission denial.
  useEffect(() => {
    if (user) {
      register();
    }
  }, [user, register]);

  const signIn = async (token: string, u: User) => {
    await tokenStore.set(token);
    setUser(u);
  };

  const signOut = async () => {
    await tokenStore.clear();
    setUser(null);
  };

  const refreshUser = async () => {
    try {
      const res = await api.get("/me");
      setUser(res.data);
    } catch {}
  };

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signOut, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
};
