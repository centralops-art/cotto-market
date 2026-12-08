import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { supabase } from "./supabase";

// Push notifications (HANDOFF.md §63 group 6). The server sends through
// Expo's push service (supabase/functions/_shared/push.ts); this file asks
// permission, saves the device's token, sets up one Android channel per
// sound, and opens the right screen when a notification is tapped.

export type SoundKey = "default" | "two-tone" | "kitchen-bell" | "order-up" | "marimba" | "pop" | "soft-rise";

/** Founder 2026-12-07: all six, Two-tone by default. */
export const DEFAULT_SOUND: SoundKey = "two-tone";
export const SOUNDS: { key: SoundKey; label: string }[] = [
  { key: "two-tone", label: "Two-tone" },
  { key: "kitchen-bell", label: "Kitchen bell" },
  { key: "order-up", label: "Order up" },
  { key: "marimba", label: "Marimba" },
  { key: "pop", label: "Pop" },
  { key: "soft-rise", label: "Soft rise" },
  { key: "default", label: "Phone's default sound" },
];

/** assets/sounds file name (Android resource names allow no "-"). */
const soundFile = (key: SoundKey) => (key === "default" ? null : `${key.replace(/-/g, "_")}.wav`);
/** Same channel ids as the server's channelFor(). */
export const channelFor = (key: SoundKey) => `cotto-${key}`;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

let channelsReady: Promise<void> | null = null;

/** Android fixes a channel's sound at creation, so there's one per sound. */
export function ensureChannels(): Promise<void> {
  if (Platform.OS !== "android") return Promise.resolve();
  channelsReady ??= Promise.all(
    SOUNDS.map(({ key, label }) =>
      Notifications.setNotificationChannelAsync(channelFor(key), {
        name: `Cotto (${label})`,
        importance: Notifications.AndroidImportance.HIGH,
        sound: soundFile(key) ?? "default",
        vibrationPattern: [0, 200, 100, 200],
      })
    )
  ).then(() => undefined);
  return channelsReady;
}

let currentToken: string | null = null;

/**
 * Asks for permission if it hasn't been asked yet (unless `ask` is false),
 * then saves this device's push token for the signed-in person. Returns the
 * permission status. Safe to call often; never throws.
 */
export async function registerForPush(ask = true): Promise<Notifications.PermissionStatus | "unavailable"> {
  try {
    await ensureChannels();
    let { status, canAskAgain } = await Notifications.getPermissionsAsync();
    if (status !== "granted" && ask && canAskAgain) {
      ({ status } = await Notifications.requestPermissionsAsync());
    }
    if (status !== "granted") return status;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    currentToken = token;
    await supabase.rpc("register_push_token", { p_token: token, p_platform: Platform.OS === "ios" ? "ios" : "android" });
    return status;
  } catch {
    // Simulators, missing Firebase setup in a dev build, no network: no push.
    return "unavailable";
  }
}

/** Before signing out: this device stops getting this person's pushes. */
export async function unregisterForPush(): Promise<void> {
  if (!currentToken) return;
  try {
    await supabase.rpc("unregister_push_token", { p_token: currentToken });
  } catch {
    // Best-effort.
  }
  currentToken = null;
}

/** Plays a sound by showing a test notification with it (no audio module needed). */
export async function previewSound(key: SoundKey, label: string): Promise<void> {
  await ensureChannels();
  await Notifications.scheduleNotificationAsync({
    content: { title: "Cotto", body: `This is the ${label} sound.`, sound: soundFile(key) ?? "default" },
    trigger: Platform.OS === "android" ? { channelId: channelFor(key) } : null,
  });
}

/** The in-app route a tapped notification asked for, if any. */
export function routeFromResponse(response: Notifications.NotificationResponse | null | undefined): string | null {
  const url = response?.notification.request.content.data?.url;
  return typeof url === "string" && url.startsWith("/") ? url : null;
}
