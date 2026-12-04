const { withAppBuildGradle, withDangerousMod } = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

// @stripe/stripe-react-native 0.81 compiles against
// com.stripe:stripe-android-issuing-push-provisioning as compileOnly (card
// push provisioning, which Cotto doesn't use). That library isn't in the app,
// and it needs com.google.android.gms:play-services-tapandpay, which Google
// only hands out privately. Two release-only steps trip over it; debug builds
// run neither:
//  1. lintVital can't resolve the Stripe module's lint classpath, so release
//     lint is turned off (checkReleaseBuilds false). JS lint and typecheck in
//     CI are unchanged.
//  2. R8 fails on the missing pushProvisioning classes, so they get a
//     -dontwarn rule. The code that references them only runs when push
//     provisioning is started, which Cotto never does.
const LINT_MARKER = "// cotto: skip release lintVital (withStripeAndroidRelease)";
const R8_MARKER = "# cotto: Stripe push provisioning isn't bundled (withStripeAndroidRelease)";

function withSkipReleaseLint(config) {
  return withAppBuildGradle(config, (config) => {
    const gradle = config.modResults;
    if (gradle.language !== "groovy" || gradle.contents.includes(LINT_MARKER)) return config;
    gradle.contents = gradle.contents.replace(
      /\nandroid\s*\{\n/,
      (match) => `${match}    ${LINT_MARKER}\n    lint {\n        checkReleaseBuilds false\n    }\n`
    );
    if (!gradle.contents.includes(LINT_MARKER)) {
      throw new Error("withStripeAndroidRelease: couldn't find the android { } block in app/build.gradle");
    }
    return config;
  });
}

function withPushProvisioningDontWarn(config) {
  return withDangerousMod(config, [
    "android",
    (config) => {
      const rulesPath = path.join(config.modRequest.platformProjectRoot, "app", "proguard-rules.pro");
      const contents = fs.existsSync(rulesPath) ? fs.readFileSync(rulesPath, "utf8") : "";
      if (!contents.includes(R8_MARKER)) {
        fs.writeFileSync(rulesPath, `${contents}\n${R8_MARKER}\n-dontwarn com.stripe.android.pushProvisioning.**\n`);
      }
      return config;
    },
  ]);
}

module.exports = function withStripeAndroidRelease(config) {
  return withPushProvisioningDontWarn(withSkipReleaseLint(config));
};
