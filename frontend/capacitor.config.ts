import type { CapacitorConfig } from '@capacitor/cli';
const config: CapacitorConfig = {
  appId: 'com.atelier.academic',
  appName: 'Atelier',
  webDir: 'dist',
  server: {androidScheme:'https',cleartext:false},
  android: {allowMixedContent:false,captureInput:false}
};
export default config;
