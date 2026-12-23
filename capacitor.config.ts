/**
 * Capacitor configuration for Runewild Android packaging (v1.1.2).
 * Intentionally avoids importing '@capacitor/cli' types so web/desktop tsc stays green
 * before Capacitor packages are installed locally.
 *
 * Local bootstrap:
 *   npm install @capacitor/core @capacitor/app
 *   npm install -D @capacitor/cli @capacitor/android
 *   npx cap add android
 *   BUILD_TARGET=desktop npm run build
 *   npx cap sync android
 */
const config = {
  appId: 'com.runewild.app',
  appName: 'Runewild',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#0F1218',
  },
  server: {
    androidScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 0,
      backgroundColor: '#0F1218',
    },
  },
};

export default config;
