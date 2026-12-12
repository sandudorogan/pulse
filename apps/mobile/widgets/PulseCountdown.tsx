import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { background, font, foregroundStyle, frame, padding } from '@expo/ui/swift-ui/modifiers';
import { LIVE_ACTIVITY_NAME, type PromptForDevice } from '@pulse/shared';
import { createLiveActivity } from 'expo-widgets';

type Props = Pick<PromptForDevice, 'promptId' | 'label' | 'showAtDevice' | 'expiresAtDevice'>;

function Countdown({ label, showAtDevice }: Props) {
  'widget';
  const accent = '#B6FF3B';
  const icon = <Image systemName="video.fill" color={accent} />;
  const interval = {
    lower: new Date(Math.min(Date.now(), showAtDevice)),
    upper: new Date(showAtDevice),
  };
  const timer = <Text timerInterval={interval} countsDown modifiers={[foregroundStyle(accent)]} />;

  return {
    banner: (
      <HStack spacing={4} modifiers={[padding({ all: 16 }), background('#0B0B12')]}>
        <VStack alignment="leading" spacing={4} modifiers={[foregroundStyle('#FFFFFF')]}>
          <Text modifiers={[foregroundStyle(accent)]}>Festival Pulse</Text>
          <Text modifiers={[font({ size: 20, weight: 'bold' })]}>{label}</Text>
          <Text>Tap to film</Text>
        </VStack>
        <Spacer />
        <VStack modifiers={[frame({ width: 96 }), font({ size: 32, weight: 'bold' })]}>
          {timer}
        </VStack>
      </HStack>
    ),
    compactLeading: icon,
    compactTrailing: timer,
    minimal: icon,
  };
}

export default createLiveActivity(LIVE_ACTIVITY_NAME, Countdown);
