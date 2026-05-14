/**
 * NotificationsContext
 * ---------------------------------------------------------------
 * In-app notification fallback layer. When push isn't available
 * (web, denied permissions, no FCM credentials), this provider:
 *
 *   1. Polls /api/notifications on a 30s interval while signed-in
 *      and the app is in foreground.
 *   2. Tracks unread count + latest notification.
 *   3. Surfaces a transient toast for any new notification that
 *      arrives after the first load.
 *
 * Components consume it via `useNotifications()`.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState, AppStateStatus } from "react-native";
import { api } from "./api";
import { useAuth } from "./AuthContext";

export type InAppNotification = {
  id: string;
  title: string;
  body: string;
  type: string;
  event?: string;
  read: boolean;
  created_at: string;
};

type Ctx = {
  items: InAppNotification[];
  unread: number;
  loading: boolean;
  toast: InAppNotification | null;
  dismissToast: () => void;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  refresh: () => Promise<void>;
};

const NotificationsContext = createContext<Ctx | null>(null);

const POLL_INTERVAL_MS = 30_000;

export const NotificationsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [items, setItems] = useState<InAppNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<InAppNotification | null>(null);
  const seenIds = useRef<Set<string>>(new Set());
  const initialized = useRef(false);
  const pollTimer = useRef<any>(null);
  const appState = useRef<AppStateStatus>(AppState.currentState);

  const dismissToast = useCallback(() => setToast(null), []);

  const refresh = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await api.get<InAppNotification[]>("/notifications");
      const next = res.data || [];
      // On first load, just seed seenIds and skip toast — we don't want to
      // spam the user with old notifications.
      if (!initialized.current) {
        next.forEach((n) => seenIds.current.add(n.id));
        initialized.current = true;
      } else {
        // The list is newest-first. Pick the most recent UNSEEN unread item.
        const fresh = next.find((n) => !seenIds.current.has(n.id) && !n.read);
        if (fresh) {
          setToast(fresh);
          // Auto-dismiss after 5s.
          setTimeout(() => {
            setToast((t) => (t?.id === fresh.id ? null : t));
          }, 5000);
        }
        next.forEach((n) => seenIds.current.add(n.id));
      }
      setItems(next);
    } catch {
      // silent — fallback layer never blocks the UI
    } finally {
      setLoading(false);
    }
  }, [user]);

  // Reset state when user changes (sign-in/out).
  useEffect(() => {
    seenIds.current = new Set();
    initialized.current = false;
    setItems([]);
    setToast(null);
    if (user) refresh();
  }, [user?.id, refresh]);

  // Foreground polling.
  useEffect(() => {
    if (!user) {
      pollTimer.current && clearInterval(pollTimer.current);
      return;
    }
    pollTimer.current && clearInterval(pollTimer.current);
    pollTimer.current = setInterval(() => {
      if (appState.current === "active") {
        refresh();
      }
    }, POLL_INTERVAL_MS);
    return () => pollTimer.current && clearInterval(pollTimer.current);
  }, [user?.id, refresh]);

  // Refresh when app comes back to foreground.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      const prev = appState.current;
      appState.current = next;
      if (prev !== "active" && next === "active" && user) {
        refresh();
      }
    });
    return () => sub.remove();
  }, [refresh, user?.id]);

  const markRead = useCallback(async (id: string) => {
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    try {
      await api.post(`/notifications/${id}/read`);
    } catch {}
  }, []);

  const markAllRead = useCallback(async () => {
    const unreadIds = items.filter((n) => !n.read).map((n) => n.id);
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    await Promise.allSettled(unreadIds.map((id) => api.post(`/notifications/${id}/read`)));
  }, [items]);

  const unread = useMemo(() => items.filter((n) => !n.read).length, [items]);

  const value: Ctx = {
    items,
    unread,
    loading,
    toast,
    dismissToast,
    markRead,
    markAllRead,
    refresh,
  };

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
};

export const useNotifications = () => {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error("useNotifications must be used inside NotificationsProvider");
  return ctx;
};
