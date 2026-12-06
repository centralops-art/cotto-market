const { withDangerousMod } = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

// Android release builds crashed at launch, before the splash screen (Android
// vc 17, 2026-12-05; HANDOFF.md §59). react-native-maps pulls in
// androidx.work 2.9.1, which uses Room 2.5.0. Room's consumer rule keeps
// RoomDatabase subclasses but not their no-arg constructors, and the
// SDK 58 / AGP 9 release build (R8 full mode) strips
// WorkDatabase_Impl.<init>(). WorkManager's startup initializer then throws
// "Unable to get provider androidx.startup.InitializationProvider". Debug and
// dev builds don't shrink code, so they never show it.
// Upstream: react-native-maps/react-native-maps#6044. Expo shipped the same
// two rules in expo-widgets (expo/expo#51337). Remove once react-native-maps
// or androidx.work ships them.
const MARKER = "# cotto: keep WorkManager/Room constructors (withWorkManagerKeepRules)";
const RULES = [
  "-keep class * extends androidx.room.RoomDatabase { <init>(); }",
  "-keep class * extends androidx.work.InputMerger { <init>(); }",
];

module.exports = function withWorkManagerKeepRules(config) {
  return withDangerousMod(config, [
    "android",
    (config) => {
      const rulesPath = path.join(config.modRequest.platformProjectRoot, "app", "proguard-rules.pro");
      const contents = fs.existsSync(rulesPath) ? fs.readFileSync(rulesPath, "utf8") : "";
      if (!contents.includes(MARKER)) {
        fs.writeFileSync(rulesPath, `${contents}\n${MARKER}\n${RULES.join("\n")}\n`);
      }
      return config;
    },
  ]);
};
