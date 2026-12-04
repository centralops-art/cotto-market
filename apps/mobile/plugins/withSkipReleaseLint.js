const { withAppBuildGradle } = require("expo/config-plugins");

// @stripe/stripe-react-native 0.81 declares
// com.stripe:stripe-android-issuing-push-provisioning as compileOnly. That
// library needs com.google.android.gms:play-services-tapandpay, which Google
// only hands out privately, so the release build's lintVital step can't
// resolve the Stripe module's lint classpath and the whole build fails.
// Debug builds don't run lintVital, so they're unaffected. Turning off
// lint on release builds removes the step. Our JS lint and typecheck in CI
// are unchanged; this only skips Android's own lint pass at assemble time.
const MARKER = "// cotto: skip release lintVital (withSkipReleaseLint)";

module.exports = function withSkipReleaseLint(config) {
  return withAppBuildGradle(config, (config) => {
    const gradle = config.modResults;
    if (gradle.language !== "groovy" || gradle.contents.includes(MARKER)) return config;
    gradle.contents = gradle.contents.replace(
      /\nandroid\s*\{\n/,
      (match) => `${match}    ${MARKER}\n    lint {\n        checkReleaseBuilds false\n    }\n`
    );
    if (!gradle.contents.includes(MARKER)) {
      throw new Error("withSkipReleaseLint: couldn't find the android { } block in app/build.gradle");
    }
    return config;
  });
};
