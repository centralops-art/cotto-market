import { View } from "react-native";
import { CottoLogo } from "./cotto-logo";

// How long the logo stays up when the app opens from closed, signed in or
// not, before going on to sign-in or Browse (founder, 2026-12-06).
export const SPLASH_MIN_MS = 1500;

export function SplashLogo() {
  return (
    <View className="flex-1 items-center justify-center bg-cotto-dark px-10">
      <CottoLogo width={360} accessibilityLabel="Cotto, fresh and local" />
    </View>
  );
}
