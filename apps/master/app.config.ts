import type { ExpoConfig } from 'expo/config';
import { MASTER_APP_ID } from '@pulse/shared/src/constants.ts';

export default {
  name: 'Pulse Master',
  slug: 'pulse-master',
  scheme: 'pulse-master',
  platforms: ['ios'],
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  ios: {
    bundleIdentifier: MASTER_APP_ID,
    supportsTablet: false,
    infoPlist: {
      NSLocalNetworkUsageDescription: 'Connect to the Mac to send schedules and stage recordings.',
      NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
    },
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    ['expo-camera', {
      cameraPermission: 'Photograph the program and film the stage.',
      microphonePermission: 'Record sound with the stage video.',
    }],
  ],
} satisfies ExpoConfig;
