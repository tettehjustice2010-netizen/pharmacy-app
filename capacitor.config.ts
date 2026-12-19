import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'org.example.pharmacy',
  appName: 'Pharmacy Manager',
  webDir: 'dist',
  android: {
    backgroundColor: '#0E6B5C',
    allowMixedContent: false,
  },
};

export default config;
