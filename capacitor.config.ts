import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ir.faslevasl.eshragh',
  appName: 'اشراق',
  webDir: 'dist',
  // This is the immutable bootstrap origin. Change the upstream behind this
  // domain instead of changing the APK configuration.
  server: {
    url: 'https://masalname.ir',
    cleartext: false,
  },
};

export default config;
