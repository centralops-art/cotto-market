import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, Text, View } from "react-native";
import { TopBarButton } from "../../src/components/top-bar-button";
import { useAuth } from "../../src/lib/auth-context";
import { DEFAULT_SOUND, SOUNDS, previewSound, registerForPush, type SoundKey } from "../../src/lib/push";
import { supabase } from "../../src/lib/supabase";

/** Account > Notifications (HANDOFF.md §63 group 6): one setting per event
 * type and the notification sound. Saved to notification_settings (0090);
 * no row = the defaults below. Receipts and refund emails always go out. */

interface Settings {
  order_updates: "push" | "text_email" | "off";
  messages: "push" | "off";
  waitlist: "push" | "email" | "off";
  delivery_jobs: "push" | "off";
  sound: SoundKey;
}

const DEFAULTS: Settings = { order_updates: "push", messages: "push", waitlist: "push", delivery_jobs: "push", sound: DEFAULT_SOUND };

export default function NotificationSettings() {
  const router = useRouter();
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const userId = session?.user.id;
  const [permission, setPermission] = useState<string | null>(null);

  useEffect(() => {
    Notifications.getPermissionsAsync()
      .then((p) => setPermission(p.status))
      .catch(() => setPermission("unavailable"));
  }, []);

  const settingsQuery = useQuery({
    queryKey: ["notification_settings", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notification_settings")
        .select("order_updates, messages, waitlist, delivery_jobs, sound")
        .maybeSingle();
      if (error) throw error;
      return { ...DEFAULTS, ...(data ?? {}) } as Settings;
    },
  });

  // Same query as the tab bar's Deliveries check (shared cache).
  const deliveryStatusQuery = useQuery({
    queryKey: ["delivery_status_for_tabs", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("vendors")
        .select("id, vendor_delivery_profiles(status)")
        .eq("owner_profile_id", userId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const isDriver =
    (deliveryStatusQuery.data?.vendor_delivery_profiles as unknown as { status: string } | null)?.status === "delivery_active";

  async function save(patch: Partial<Settings>) {
    const next = { ...(settingsQuery.data ?? DEFAULTS), ...patch };
    queryClient.setQueryData(["notification_settings", userId], next);
    const { error } = await supabase.from("notification_settings").upsert({ profile_id: userId!, ...next }, { onConflict: "profile_id" });
    if (error) {
      Alert.alert("Couldn't save", error.message);
      await queryClient.invalidateQueries({ queryKey: ["notification_settings", userId] });
    }
  }

  async function turnOn() {
    const status = await registerForPush(true);
    setPermission(status);
    if (status === "denied") Linking.openSettings().catch(() => undefined);
  }

  const s = settingsQuery.data;

  return (
    <ScrollView className="flex-1 bg-cotto-dark" contentContainerStyle={{ padding: 24, paddingTop: 64, paddingBottom: 48, gap: 20 }}>
      <TopBarButton icon="back" label="Back" accessibilityLabel="Back" className="self-start" onPress={() => router.back()} />
      <Text className="text-2xl font-bold text-white">Notifications</Text>

      {permission && permission !== "granted" && (
        <View className="gap-2 rounded-lg border border-cotto-accent/60 bg-cotto-accent/10 p-4">
          <Text className="text-white">
            {permission === "unavailable"
              ? "Push notifications aren't available in this version of the app. Until you update, you'll get texts and emails instead."
              : "Notifications are off for Cotto on this phone. Until you turn them on, you'll get texts and emails instead of pushes."}
          </Text>
          {permission !== "unavailable" && (
            <Pressable className="self-start rounded-md bg-cotto-accent px-4 py-2" onPress={turnOn}>
              <Text className="font-semibold text-white">Turn on notifications</Text>
            </Pressable>
          )}
        </View>
      )}

      {!s ? (
        <ActivityIndicator color="#D96A3E" />
      ) : (
        <>
          <Choice
            title="Order updates"
            hint="Confirmed, ready, on the way, delivered. Texts go only to numbers that agreed to them at signup."
            value={s.order_updates}
            options={[
              ["push", "Push"],
              ["text_email", "Text & email"],
              ["off", "Off"],
            ]}
            onChange={(order_updates) => save({ order_updates })}
          />
          <Choice
            title="Messages on an order"
            hint="When the kitchen or the customer writes to you."
            value={s.messages}
            options={[
              ["push", "Push"],
              ["off", "Off"],
            ]}
            onChange={(messages) => save({ messages })}
          />
          <Choice
            title="Waitlist"
            hint="When a sold-out dish you're waiting for is back."
            value={s.waitlist}
            options={[
              ["push", "Push"],
              ["email", "Email"],
              ["off", "Off"],
            ]}
            onChange={(waitlist) => save({ waitlist })}
          />
          {isDriver && (
            <Choice
              title="New delivery jobs"
              hint="While you're on duty, when a delivery in your region needs a driver."
              value={s.delivery_jobs}
              options={[
                ["push", "Push"],
                ["off", "Off"],
              ]}
              onChange={(delivery_jobs) => save({ delivery_jobs })}
            />
          )}

          <View className="gap-2">
            <Text className="font-semibold text-white">Sound</Text>
            <Text className="text-xs text-white/50">Tap one to choose it and hear it.</Text>
            {SOUNDS.map(({ key, label }) => {
              const selected = s.sound === key;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  className={`flex-row items-center justify-between rounded-lg border px-4 py-3 ${
                    selected ? "border-cotto-accent bg-cotto-accent/15" : "border-white/15"
                  }`}
                  onPress={() => {
                    void save({ sound: key });
                    if (permission === "granted") void previewSound(key, label).catch(() => undefined);
                  }}
                >
                  <Text className={selected ? "text-cotto-accent" : "text-white"}>{label}</Text>
                  <Text className={selected ? "text-cotto-accent" : "text-white/30"}>{selected ? "◉" : "○"}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text className="text-xs text-white/50">
            Receipts and refund emails always come, whatever you choose here.
          </Text>
        </>
      )}
    </ScrollView>
  );
}

function Choice<T extends string>({
  title,
  hint,
  value,
  options,
  onChange,
}: {
  title: string;
  hint: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <View className="gap-2">
      <Text className="font-semibold text-white">{title}</Text>
      <Text className="text-xs text-white/50">{hint}</Text>
      <View className="flex-row gap-2">
        {options.map(([key, label]) => {
          const selected = value === key;
          return (
            <Pressable
              key={key}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              className={`flex-1 items-center rounded-md border py-2 ${selected ? "border-cotto-accent bg-cotto-accent/20" : "border-white/15"}`}
              onPress={() => onChange(key)}
            >
              <Text className={selected ? "text-cotto-accent" : "text-white/80"}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
