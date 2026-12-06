import { Image, View } from "react-native";
import { COTTO_LOGO, COTTO_LOGO_ASPECT_RATIO } from "../lib/logo";

// How long the logo stays up when the app opens from closed, signed in or
// not, before going on to sign-in or Browse (founder, 2026-12-06).
export const SPLASH_MIN_MS = 1500;

export function SplashLogo() {
  return (
    <View className="flex-1 items-center justify-center bg-cotto-dark px-10">
      <Image
        source={COTTO_LOGO}
        accessibilityRole="image"
        accessibilityLabel="Cotto, fresh and local"
        resizeMode="contain"
        style={{ width: "100%", maxWidth: 360, aspectRatio: COTTO_LOGO_ASPECT_RATIO }}
      />
    </View>
  );
}
