import type { CapacitorConfig } from '@capacitor/cli';
const config: CapacitorConfig = {
  appId: 'com.atelier.academic',
  appName: 'Atelier',
  webDir: 'dist',
  loggingBehavior: 'none', // Capacitor debug logging puede incluir los argumentos de plugin.
  plugins: {CapacitorHttp:{disabled:true},CapacitorCookies:{disabled:true}},
  server: {androidScheme:'https',cleartext:false},
  android: {allowMixedContent:false,captureInput:false,webContentsDebuggingEnabled:false}
};
export default config;
