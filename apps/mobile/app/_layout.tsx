import "../global.css";
import "../src/lib/sentry";
import Ionicons from "@expo/vector-icons/Ionicons";
import { StripeProvider } from "@stripe/stripe-react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import { needsPhoneVerification } from "@cotto/shared";
import { Stack, useRouter, useSegments } from "expo-router";
import { useEffect, useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { queryClient } from "../src/lib/query-client";
import { AuthProvider, useAuth } from "../src/lib/auth-context";
import { AppErrorBoundary } from "../src/components/error-boundary";
import { SPLASH_MIN_MS, SplashLogo } from "../src/components/splash-logo";
import { Sentry } from "../src/lib/sentry";
import { useSideInsets } from "../src/lib/side-insets";

import { STRIPE_MERCHANT_IDENTIFIER, STRIPE_PUBLISHABLE_KEY } from "../src/lib/stripe-config";

function RootNavigation() {
  const { session, profile, loading, isPasswordRecovery } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const sideInsets = useSideInsets();
  // Keep the logo up for SPLASH_MIN_MS on every cold start, then route.
  const [splashDone, setSplashDone] = useState(false);
  useEffect(() => {
    // Load the icon font during the splash so Back/Favorite icons don't pop in.
    Ionicons.loadFont().catch(() => {});
    const timer = setTimeout(() => setSplashDone(true), SPLASH_MIN_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (loading || !splashDone) return;

    const inAuthGroup = segments[0] === "(auth)";
    const inAppGroup = segments[0] === "(app)";
    const onCompleteProfile = segments.includes("complete-profile");

    if (isPasswordRecovery) return; // hold on reset-password until they finish

    if (!session) {
      if (!inAuthGroup) router.replace("/(auth)/sign-in");
      return;
    }

    // No phone, or a new/changed one not yet confirmed by a texted code
    // (§61 group E; accounts that had a phone before 0086 aren't asked).
    if (profile && needsPhoneVerification(profile)) {
      if (!onCompleteProfile) router.replace("/(app)/complete-profile");
      return;
    }

    if (!inAppGroup || onCompleteProfile) {
      router.replace("/(app)/(tabs)");
    }
  }, [session, profile, loading, splashDone, segments, router, isPasswordRecovery]);

  // The logo (not a spinner) while signing in from storage; once loaded,
  // the Stack opens on app/index.tsx, the same logo, until splashDone.
  if (loading) return <SplashLogo />;

  // (app) pads its own screens (its tab bar must stay edge to edge); sign-in
  // and the opening logo get the side padding here (§63 group 7).
  return (
    <Stack
      screenOptions={({ route }) => ({
        headerShown: false,
        contentStyle: route.name === "(app)" ? undefined : sideInsets,
      })}
    />
  );
}

function RootLayout() {
  return (
    <AppErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <StripeProvider publishableKey={STRIPE_PUBLISHABLE_KEY} merchantIdentifier={STRIPE_MERCHANT_IDENTIFIER}>
            <QueryClientProvider client={queryClient}>
              <AuthProvider>
                <StatusBar style="auto" />
                <RootNavigation />
              </AuthProvider>
            </QueryClientProvider>
          </StripeProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </AppErrorBoundary>
  );
}

export default Sentry.wrap(RootLayout);
