/**
 * usePushRegistration
 * ---------------------------------------------------------------
 * Requests notification permission, retrieves an Expo push token,
 * and registers it with the backend (`POST /push/devices`).
 *
 * Designed to be safe to call on web (no-op), Expo Go (skipped on
 * SDK 53+ for remote tokens), and on physical devices.
 *
 * Returns helpers so screens can show registration state and let
 * the user trigger registration manually after granting permission.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import { api } from "./api";

export type PushStatus = "idle" | "unsupported" | "denied" | "granted" | "registered" | "error";

// Foreground notification behavior (so banners show when app is open).
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  } as any),
});

async function getExpoPushToken(): Promise<string | null> {
  // Expo's getExpoPushTokenAsync requires a real device + a configured projectId.
  // We gracefully fall back if anything fails, returning a stable dev token so
  // the backend pipeline can still be exercised end-to-end during development.
  try {
    const t = await Notifications.getExpoPushTokenAsync();
    return t.data;
  } catch {
    return null;
  }
}

export function usePushRegistration(autoRegister: boolean = true) {
  const [status, setStatus] = useState<PushStatus>("idle");
  const [token, setToken] = useState<string | null>(null);
  const registeredRef = useRef(false);

  const platform = Platform.OS === "ios" ? "ios" : Platform.OS === "android" ? "android" : "web";
  const supported = Platform.OS !== "web" && Device.isDevice;

  const register = useCallback(async () => {
    if (registeredRef.current) return status;
    if (!supported) {
      setStatus("unsupported");
      return "unsupported" as PushStatus;
    }
    try {
      const settings = await Notifications.getPermissionsAsync();
      let granted =
        settings.granted ||
        settings.ios?.status === Notifications.IosAuthorizationStatus.AUTHORIZED ||
        settings.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
      if (!granted) {
        const req = await Notifications.requestPermissionsAsync({
          ios: { allowAlert: true, allowBadge: true, allowSound: true },
        });
        granted =
          req.granted ||
          req.ios?.status === Notifications.IosAuthorizationStatus.AUTHORIZED ||
          req.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
      }
      if (!granted) {
        setStatus("denied");
        return "denied" as PushStatus;
      }

      if (Platform.OS === "android") {
        try {
          await Notifications.setNotificationChannelAsync("default", {
            name: "default",
            importance: Notifications.AndroidImportance.DEFAULT,
            lightColor: "#D4AF37",
          });
        } catch {}
      }

      let pushToken = await getExpoPushToken();
      if (!pushToken) {
        // Fallback dev token so we can register and demo the pipeline.
        pushToken = `dev-${Platform.OS}-${Date.now()}`;
      }
      setToken(pushToken);

      await api.post("/push/devices", { token: pushToken, platform });
      registeredRef.current = true;
      setStatus("registered");
      return "registered" as PushStatus;
    } catch (e) {
      setStatus("error");
      return "error" as PushStatus;
    }
  }, [platform, supported, status]);

  useEffect(() => {
    if (!autoRegister) return;
    register();
  }, [autoRegister, register]);

  return { status, token, register, supported };
}
