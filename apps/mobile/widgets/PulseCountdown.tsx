import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  background, clipShape, font, foregroundStyle, kerning, monospacedDigit, padding, textCase,
} from '@expo/ui/swift-ui/modifiers';
import { LIVE_ACTIVITY_NAME, type PromptForDevice } from '@pulse/shared';
import { createLiveActivity } from 'expo-widgets';

type Props = Pick<PromptForDevice, 'promptId' | 'label' | 'showAtDevice' | 'expiresAtDevice'>;

// Look: docs/design-spec.md section 8. "PULSE" stands in for the swirl until the logo is cleared (13.1).
function Countdown({ label, showAtDevice }: Props) {
  'widget';
  const pink = '#FF93D9';
  const interval = { lower: new Date(Math.min(Date.now(), showAtDevice)), upper: new Date(showAtDevice) };
  const timer = (size: number) => (
    <Text timerInterval={interval} countsDown
      modifiers={[font({ size, weight: 'black' }), monospacedDigit(), foregroundStyle(pink)]} />
  );
  const mark = <Image systemName="waveform.path" color={pink} />;

  return {
    banner: (
      <VStack alignment="leading" spacing={6} modifiers={[padding({ all: 16 }), background('#000000')]}>
        <HStack spacing={8}>
          <Text modifiers={[font({ size: 15, weight: 'black' }), kerning(-0.3), foregroundStyle('#FFFFFF')]}>PULSE</Text>
          <Text modifiers={[font({ size: 15, weight: 'bold' }), foregroundStyle('#FFFFFF')]}>Festival Pulse</Text>
          <Spacer />
          <Text modifiers={[
            font({ size: 12, weight: 'bold' }), textCase('uppercase'), foregroundStyle('#FFFFFF'),
            padding({ horizontal: 10, vertical: 4 }), background('#1A1A1A'), clipShape('capsule'),
          ]}>{label}</Text>
        </HStack>
        {timer(56)}
        <Text modifiers={[font({ size: 15 }), foregroundStyle('#FFFFFF99')]}>Tap to film</Text>
      </VStack>
    ),
    compactLeading: mark,
    compactTrailing: timer(15),
    minimal: mark,
  };
}

export default createLiveActivity(LIVE_ACTIVITY_NAME, Countdown);
