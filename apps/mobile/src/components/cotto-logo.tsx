import { Image, View, useWindowDimensions } from "react-native";
import { COTTO_LOGO, COTTO_LOGO_ASPECT_RATIO } from "../lib/logo";

// The Cotto logo at a fixed size. iOS build 18 drew the Browse logo at the
// PNG's own 720x592 size, far past the screen edge, even though the Image's
// style asked for 150 wide with an aspect ratio. So the size goes on a plain
// View with explicit width and height (never larger than the screen minus
// margins), the image fills that box, and the box clips anything outside it.
export function CottoLogo({
  width,
  margin = 48,
  accessibilityLabel = "Cotto",
  accessibilityRole = "image",
}: {
  width: number;
  margin?: number;
  accessibilityLabel?: string;
  accessibilityRole?: "image" | "header";
}) {
  const { width: screenWidth } = useWindowDimensions();
  const w = Math.round(Math.max(80, Math.min(width, screenWidth - margin)));
  const h = Math.round(w / COTTO_LOGO_ASPECT_RATIO);
  return (
    <View
      style={{ width: w, height: h, alignSelf: "center", overflow: "hidden" }}
      accessible
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
    >
      {/* Sized by className like every other Image in the app, plus the box. */}
      <Image source={COTTO_LOGO} resizeMode="contain" className="h-full w-full" style={{ width: w, height: h }} />
    </View>
  );
}
