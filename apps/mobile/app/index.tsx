import { View } from "react-native";
import { CottoLogo } from "../src/components/cotto-logo";

export default function SplashScreen() {
  return (
    <View className="flex-1 items-center justify-center bg-cotto-dark px-10">
      <CottoLogo width={360} margin={80} accessibilityLabel="Cotto, fresh and local" />
    </View>
  );
}
