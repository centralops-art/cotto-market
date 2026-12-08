// Push notifications through Expo's push service (HANDOFF.md §63 group 6).
// Expo forwards to Apple (APNs) and Google (FCM); the keys live in EAS
// credentials, not here. Optional EXPO_ACCESS_TOKEN secret, if "enhanced push
// security" is ever turned on for the project.
//
// Best-effort everywhere: a failed push is logged to audit_log and never
// fails the caller.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

export type PushEvent = "order_updates" | "messages" | "waitlist" | "delivery_jobs";

export interface NotificationSettings {
  order_updates: "push" | "text_email" | "off";
  messages: "push" | "off";
  waitlist: "push" | "email" | "off";
  delivery_jobs: "push" | "off";
  sound: string;
}

export const DEFAULT_SETTINGS: NotificationSettings = {
  order_updates: "push",
  messages: "push",
  waitlist: "push",
  delivery_jobs: "push",
  sound: "two-tone",
};

/** Android notification channel per sound; the app creates the same ones
 * (src/lib/push.ts). Android fixes a channel's sound when it's created. */
export function channelFor(sound: string): string {
  return `cotto-${sound}`;
}

export interface PushMessage {
  title: string;
  body: string;
  /** In-app route to open when tapped, e.g. "/order-tracking/<id>". */
  url?: string;
}

export async function loadSettings(service: SupabaseClient, profileIds: string[]): Promise<Map<string, NotificationSettings>> {
  const out = new Map<string, NotificationSettings>();
  for (const id of profileIds) out.set(id, { ...DEFAULT_SETTINGS });
  if (profileIds.length === 0) return out;
  const { data } = await service
    .from("notification_settings")
    .select("profile_id, order_updates, messages, waitlist, delivery_jobs, sound")
    .in("profile_id", profileIds);
  for (const row of data ?? []) {
    const { profile_id, ...s } = row as NotificationSettings & { profile_id: string };
    out.set(profile_id, s);
  }
  return out;
}

/** Profiles (of those given) with at least one device registered. */
export async function profilesWithDevices(service: SupabaseClient, profileIds: string[]): Promise<Set<string>> {
  if (profileIds.length === 0) return new Set();
  const { data } = await service.from("push_tokens").select("profile_id").in("profile_id", profileIds);
  return new Set((data ?? []).map((r) => r.profile_id as string));
}

/**
 * Sends one message to every device of each profile, with that person's
 * sound. Returns how many profiles had a device. Tokens Expo reports as
 * gone (app deleted) are removed.
 */
export async function sendPush(service: SupabaseClient, profileIds: string[], msg: PushMessage): Promise<number> {
  const ids = Array.from(new Set(profileIds));
  if (ids.length === 0) return 0;
  const [{ data: tokens }, settings] = await Promise.all([
    service.from("push_tokens").select("token, profile_id").in("profile_id", ids),
    loadSettings(service, ids),
  ]);
  if (!tokens || tokens.length === 0) return 0;

  const messages = tokens.map((t) => {
    const sound = settings.get(t.profile_id)?.sound ?? DEFAULT_SETTINGS.sound;
    return {
      to: t.token,
      title: msg.title,
      body: msg.body,
      data: msg.url ? { url: msg.url } : {},
      // Files are two_tone.wav etc. (Android resource names allow no "-").
      sound: sound === "default" ? "default" : `${sound.replace(/-/g, "_")}.wav`,
      channelId: channelFor(sound),
      priority: "high",
    };
  });

  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
  const accessToken = Deno.env.get("EXPO_ACCESS_TOKEN");
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  for (let i = 0; i < messages.length; i += 100) {
    const batch = messages.slice(i, i + 100);
    try {
      const res = await fetch("https://exp.host/--/api/v2/push/send", { method: "POST", headers, body: JSON.stringify(batch) });
      if (!res.ok) throw new Error(`Expo push error (${res.status}): ${await res.text()}`);
      const result = (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
      const gone = (result.data ?? [])
        .map((r, j) => (r.status === "error" && r.details?.error === "DeviceNotRegistered" ? batch[j]!.to : null))
        .filter((t): t is string => !!t);
      if (gone.length) await service.from("push_tokens").delete().in("token", gone);
    } catch (err) {
      await service.from("audit_log").insert({
        action: "push_send_failed",
        target_table: "push_tokens",
        reason: (err as Error).message,
        metadata: { title: msg.title, devices: batch.length },
      });
    }
  }
  return new Set(tokens.map((t) => t.profile_id)).size;
}
