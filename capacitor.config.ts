import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.horsey.community',
  appName: 'Horsey',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
