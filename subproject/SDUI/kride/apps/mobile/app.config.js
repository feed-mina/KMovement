/**
 * Adds the Google Maps key to the Android build only when one is supplied.
 *
 * Without a key, react-native-maps' Google map aborts the app on Android
 * (KRIDE_FOCUS crash, 2026-12-14 screen test). KrideMap shows a notice instead
 * of the map when EXPO_PUBLIC_GOOGLE_MAPS_API_KEY is unset, and this file puts
 * the same key into AndroidManifest when it is set. Everything else stays in
 * app.json, which the release workflow reads for the version check.
 */
module.exports = ({ config }) => {
  const key = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!key) return config;
  return {
    ...config,
    android: {
      ...config.android,
      config: { ...(config.android?.config ?? {}), googleMaps: { apiKey: key } },
    },
  };
};
