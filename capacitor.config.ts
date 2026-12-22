import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.saferound.chat',
  appName: 'SafeRound',
  webDir: 'dist',
  server: {
    // Runs local WebView bundle under https://localhost so Web Crypto API (AES-GCM) works 100% offline
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
