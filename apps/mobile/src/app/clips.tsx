import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { serverNow } from '@pulse/app-kit';
import Timeline from '../Timeline';
import { openPrompt, RECORD_NOW } from '../session';
import { useStore } from '../state';
import { theme } from '../theme';
import { Button, RoundButton, s } from '../ui';

export default function MyClips() {
  const { top } = useSafeAreaInsets();
  const offset = useStore((st) => st.clockOffsetMs);
  const [now, setNow] = useState(() => serverNow(offset));

  useFocusEffect(useCallback(() => {
    const tick = () => setNow(serverNow(offset));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [offset]));

  return (
    <View style={[s.screen, { paddingTop: top + theme.space.sm }]}>
      <View style={[s.row, { justifyContent: 'space-between', paddingHorizontal: theme.space.md }]}>
        <RoundButton icon="chevron" label="Back" style={{ backgroundColor: theme.color.surface }}
          onPress={() => router.canGoBack() ? router.back() : router.replace('/')} />
        <Button title="New video" onPress={() => openPrompt(RECORD_NOW)} />
      </View>
      <Timeline now={now}>
        <Text style={[s.hero, { marginTop: theme.space.md }]}>My clips</Text>
      </Timeline>
    </View>
  );
}
