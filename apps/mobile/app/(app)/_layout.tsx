import { useLastNotificationResponse } from "expo-notifications";
import { Stack, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { useAuth } from "../../src/lib/auth-context";
import { registerForPush, routeFromResponse } from "../../src/lib/push";

export default function AppLayout() {
  usePushSetup();
  return <Stack screenOptions={{ headerShown: false }} />;
}

/** Signed in (not as a guest): ask for notifications once and save this
 * device; open the screen a tapped notification points to (§63 group 6). */
function usePushSetup() {
  const { session } = useAuth();
  const router = useRouter();
  const userId = session && !session.user.is_anonymous ? session.user.id : null;

  useEffect(() => {
    if (userId) void registerForPush(true);
  }, [userId]);

  const response = useLastNotificationResponse();
  const handled = useRef<string | null>(null);
  useEffect(() => {
    const id = response?.notification.request.identifier ?? null;
    const route = routeFromResponse(response);
    if (!userId || !id || !route || handled.current === id) return;
    handled.current = id;
    router.push(route as never);
  }, [response, userId, router]);
}
