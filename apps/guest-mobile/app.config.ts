import { ExpoConfig, ConfigContext } from 'expo/config';

// API_BASE_URL is read from the environment at build/start time, e.g.:
//   API_BASE_URL=http://192.168.1.50:4000/api/v1 npx expo start
// (Use your machine's LAN IP, not localhost, when testing on a physical
// device — the phone can't resolve the dev machine's "localhost".)
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Your Stay',
  slug: 'hospitality-saas-guest',
  scheme: 'hospitalitysaas',
  version: '0.1.0',
  orientation: 'portrait',
  userInterfaceStyle: 'dark',
  backgroundColor: '#14181C',
  ios: {
    supportsTablet: false,
    bundleIdentifier: 'com.hospitalitysaas.guest',
  },
  android: {
    package: 'com.hospitalitysaas.guest',
    adaptiveIcon: {
      backgroundColor: '#14181C',
    },
  },
  extra: {
    apiBaseUrl: process.env.API_BASE_URL ?? 'http://localhost:4000/api/v1',
  },
});