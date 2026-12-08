import type { ConfigContext, ExpoConfig } from "expo/config";

// app.json holds the config; this adds what comes from the environment.
// GOOGLE_MAPS_ANDROID_API_KEY is an EAS environment variable (sensitive),
// for the cart map on Android (HANDOFF.md §58 group 7). Never commit it.
// iOS uses Apple Maps, which needs no key.
// GOOGLE_SERVICES_JSON is an EAS file variable (founder's Firebase project,
// docs/push-notifications-setup.md) for Android push (§63 group 6). Without
// it the app builds and runs, with no push on Android.
export default ({ config }: ConfigContext): ExpoConfig =>
  ({
    ...config,
    android: {
      ...config.android,
      ...(process.env.GOOGLE_SERVICES_JSON ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON } : {}),
    },
    plugins: [
      ...(config.plugins ?? []),
      ["react-native-maps", { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY }],
    ],
  }) as ExpoConfig;
