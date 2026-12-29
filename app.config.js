'use strict';

/**
 * Dynamic Expo config overlay.
 *
 * `app.json` stays the static source of truth (including `expo.version` for
 * `pnpm run check:version`). Build-time signing paths and CI build numbers are
 * injected via environment variables so secrets never land in git.
 *
 * APP_VARIANT=custom (set by CI on the custom branch) switches the app
 * identity to the personal second-development build so it can coexist with
 * the official app: distinct package/bundle id, display name and scheme.
 * The id must never change once shipped, or upgrades become a new app.
 */
const CUSTOM_VARIANT = {
  name: 'OctopBot 自用',
  scheme: 'octopbot-custom',
  applicationId: 'io.github.lds8852.octopbot',
};

module.exports = ({ config }) => {
  const signingConfigFile = process.env.EXPO_HARMONY_SIGNING_CONFIG_FILE;
  const harmonyVersionCode = process.env.EXPO_HARMONY_VERSION_CODE;
  const iosBuildNumber = process.env.EXPO_IOS_BUILD_NUMBER;
  const isCustom = process.env.APP_VARIANT === 'custom';

  return {
    ...config,
    ...(isCustom ? { name: CUSTOM_VARIANT.name, scheme: CUSTOM_VARIANT.scheme } : {}),
    ios: {
      ...config.ios,
      ...(isCustom ? { bundleIdentifier: CUSTOM_VARIANT.applicationId } : {}),
      ...(iosBuildNumber ? { buildNumber: String(iosBuildNumber) } : {}),
    },
    android: {
      ...config.android,
      ...(isCustom ? { package: CUSTOM_VARIANT.applicationId } : {}),
    },
    harmony: {
      ...config.harmony,
      ...(signingConfigFile ? { signingConfigFile } : {}),
      ...(harmonyVersionCode ? { versionCode: Number(harmonyVersionCode) } : {}),
    },
  };
};
