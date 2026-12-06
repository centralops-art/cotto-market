import { Image, View, useWindowDimensions } from "react-native";
import { COTTO_LOGO, COTTO_LOGO_ASPECT_RATIO } from "../lib/logo";

// The Cotto logo at a fixed size. iOS build 18 drew the Browse logo at the
// PNG's own 720x592 size, far past the screen edge, even though the Image's
// style asked for 150 wide with an aspect ratio. So the size goes on a plain
// View with explicit width and height, the image fills that box, and the box
// clips anything outside it. Never more than 60% of the screen width
// (founder, 2026-12-05): the logo isn't meant to fill the screen.
const MAX_SCREEN_FRACTION = 0.6;
export function CottoLogo({
  width,
  accessibilityLabel = "Cotto",
  accessibilityRole = "image",
  align = "center",
}: {
  width: number;
  accessibilityLabel?: string;
  accessibilityRole?: "image" | "header";
  align?: "center" | "left";
}) {
  const { width: screenWidth } = useWindowDimensions();
  const w = Math.round(Math.max(80,Math.min(width, screenWidth * MAX_SCREEN_FRACTION)));
  const h = Math.round(w / COTTO_LOGO_ASPECT_RATIO);
  return (
    <View
      style={{ width: w, height: h, alignSelf: align === "left" ? "flex-start" : "center", overflow: "hidden" }}
      accessible
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
    >
      {/* Sized by className like every other Image in the app, plus the box. */}
      <Image source={COTTO_LOGO} resizeMode="contain" className="h-full w-full" style={{ width: w, height: h }} />
    </View>
  );
}
