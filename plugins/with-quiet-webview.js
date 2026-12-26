const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

/*
 * Keeps Android's WebView, which shows a conversation's files, from sending Google
 * diagnostic data about its use in this app.
 */

module.exports = function withQuietWebView(config) {
  return withAndroidManifest(config, (manifestConfig) => {
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(
      AndroidConfig.Manifest.getMainApplicationOrThrow(manifestConfig.modResults),
      'android.webkit.WebView.MetricsOptOut',
      'true',
    );
    return manifestConfig;
  });
};
