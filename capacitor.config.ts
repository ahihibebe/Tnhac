import type { CapacitorConfig } from '@capacitor/cli';

const serverUrl = process.env.TNHAC_SERVER_URL?.trim();

const config: CapacitorConfig = {
  appId: 'com.tnhac.player',
  appName: 'TNhac',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
    backgroundColor: '#ffffff',
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
  },
  server: {
    androidScheme: 'https',
    ...(serverUrl
      ? {
          url: serverUrl,
          cleartext: true,
        }
      : {}),
  },
};

export default config;
