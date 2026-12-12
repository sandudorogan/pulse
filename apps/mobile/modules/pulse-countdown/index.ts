// JS side of the local Android module (tech spec 7). Null on iPhone and in
// builds made before the module was added, so callers use `PulseCountdown?.`.
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

export interface CountdownProps {
  promptId: string;
  label: string;
  showAtDevice: number;
  expiresAtDevice: number;
  /** Default true. False when the app is open: the Prompt screen gives its own haptics. */
  vibrate?: boolean;
}

interface PulseCountdownModule {
  showCountdown(props: CountdownProps): void;
  cancel(promptId: string): void;
  canPromote(): boolean;
  openPromotionSettings(): void;
}

export const PulseCountdown: PulseCountdownModule | null =
  Platform.OS === 'android' ? requireOptionalNativeModule<PulseCountdownModule>('PulseCountdown') : null;
