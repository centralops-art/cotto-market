import type { ConfigContext, ExpoConfig } from "expo/config";

// app.json holds the config; this adds what comes from the environment.
// GOOGLE_MAPS_ANDROID_API_KEY is an EAS environment variable (sensitive),
// for the cart map on Android (HANDOFF.md §58 group 7). Never commit it.
// iOS uses Apple Maps, which needs no key.
export default ({ config }: ConfigContext): ExpoConfig =>
  ({
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      ["react-native-maps", { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY }],
    ],
  }) as ExpoConfig;
