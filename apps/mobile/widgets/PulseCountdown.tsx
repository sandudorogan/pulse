import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  background, clipShape, font, foregroundStyle, kerning, monospacedDigit, padding, textCase,
} from '@expo/ui/swift-ui/modifiers';
import { LIVE_ACTIVITY_NAME, type PromptForDevice } from '@pulse/shared';
import { createLiveActivity, type LiveActivityEnvironment } from 'expo-widgets';

type Props = Pick<PromptForDevice, 'promptId' | 'label' | 'showAtDevice' | 'expiresAtDevice'> | { waiting: true };

// Look: docs/design-spec.md section 8. "PULSE" stands in for the swirl until the logo is cleared (13.1).
function Countdown(props: Props, environment: LiveActivityEnvironment) {
  'widget';
  const pink = '#FF93D9';
  const mark = <Image systemName="waveform.path" color={pink} />;
  if ('waiting' in props) {
    const status = environment.isStale ? 'Open Pulse to reconnect' : 'Waiting for a key moment';
    return {
      banner: <HStack spacing={8} modifiers={[padding({ all: 16 })]}>{mark}<Text>{status}</Text></HStack>,
      compactLeading: mark,
      compactTrailing: <Text>Pulse</Text>,
      minimal: mark,
    };
  }
  const { label, showAtDevice } = props;
  const interval = { lower: new Date(Math.min(Date.now(), showAtDevice)), upper: new Date(showAtDevice) };
  const timer = (size: number) => (
    <Text timerInterval={interval} countsDown
      modifiers={[font({ size, weight: 'black' }), monospacedDigit(), foregroundStyle(pink)]} />
  );
  return {
    expandedCenter: <Text>{label}</Text>,
    expandedBottom: timer(42),
    banner: (
      <VStack alignment="leading" spacing={6} modifiers={[padding({ all: 16 }), background('#000000')]}>
        <HStack spacing={8}>
          <Text modifiers={[font({ size: 15, weight: 'black' }), kerning(-0.3), foregroundStyle('#FFFFFF')]}>PULSE</Text>
          <Text modifiers={[font({ size: 15, weight: 'bold' }), foregroundStyle('#FFFFFF')]}>Pulse</Text>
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
