import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.ionic.starter',
  appName: 'ERPNext Companion',
  webDir: 'www',
  // Dev only: lets the app reach an ERPNext server on plain http (e.g. http://192.168.1.20:8000).
  // Remove once the server uses https.
  server: { cleartext: true },
  plugins: {
    // Route HTTP through native code so ERPNext's CORS policy doesn't block requests on device.
    CapacitorHttp: { enabled: true },
  },
};

export default config;
