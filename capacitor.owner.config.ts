import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.alnajah.owner',
  appName: 'النجاح - إدارة المالك',
  webDir: 'dist-owner',
  bundledWebRuntime: false,
  android: { allowMixedContent: false }
};
export default config;
