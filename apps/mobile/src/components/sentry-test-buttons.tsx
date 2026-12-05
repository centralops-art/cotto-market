import { Alert, Pressable, Text, View } from "react-native";
import { Sentry } from "../lib/sentry";

// Admin-only check that crash reporting works in a store build (gate test,
// HANDOFF §54 A). Sentry is off in dev builds, so these only report from
// TestFlight / Play builds. Calls Sentry directly: an error thrown from a
// button press never reaches an error boundary, so it wouldn't be reported.

const ADMIN_ROLES = new Set(["ops_admin", "ops_owner"]);

export function isCottoAdmin(role: string | null | undefined): boolean {
  return !!role && ADMIN_ROLES.has(role);
}

export function SentryTestButtons() {
  async function sendTestError() {
    const id = Sentry.captureException(new Error(`Cotto test error from the Account screen (${new Date().toISOString()})`));
    await Sentry.flush();
    Alert.alert(
      "Test error sent",
      __DEV__
        ? "This is a dev build, where Sentry is off, so nothing was sent. Use a TestFlight or Play build."
        : `Look for it in Sentry's cotto-mobile Issues in a minute or two. Event ${id.slice(0, 8)}.`
    );
  }

  function testCrash() {
    Alert.alert(
      "Crash the app?",
      "The app closes right away. Open it again: Sentry gets the crash report on that next launch.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Crash", style: "destructive", onPress: () => Sentry.nativeCrash() },
      ]
    );
  }

  return (
    <View className="mt-8 gap-2 rounded-lg border border-white/10 p-4">
      <Text className="font-semibold text-white">Crash reporting test (admins only)</Text>
      <Pressable className="items-center rounded-lg border border-white/20 py-3" onPress={sendTestError}>
        <Text className="text-white">Send a test error to Sentry</Text>
      </Pressable>
      <Pressable className="items-center rounded-lg border border-red-400/40 py-3" onPress={testCrash}>
        <Text className="text-red-400">Test crash</Text>
      </Pressable>
    </View>
  );
}
