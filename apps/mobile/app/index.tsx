import { Image, View } from "react-native";
import { COTTO_LOGO, COTTO_LOGO_ASPECT_RATIO } from "../src/lib/logo";

export default function SplashScreen() {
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
