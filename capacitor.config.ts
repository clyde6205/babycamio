import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.babycam.app',
  appName: 'BabyCam.io',
  webDir: 'dist',
  server: {
    // The Android app loads the live site, so every update reaches users instantly
    // without a new download from the store. The bundled copy in dist is the offline fallback.
    url: 'https://babycam.io',
    androidScheme: 'https',
    allowNavigation: ['babycam.io', 'www.babycam.io'],
  },
  plugins: {
    AdMob: {
      // Production AdMob App ID comes from BABYCAM_ADMOB_APP_ID at sync time; Google's sample ID is the safe default.
      appId: process.env.BABYCAM_ADMOB_APP_ID || 'ca-app-pub-3940256099942544~3347511713',
    },
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 2000,
      backgroundColor: '#0a1628',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0a1628',
    },
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#0a1628',
  },
};

export default config;
