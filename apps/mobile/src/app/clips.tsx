import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { serverNow } from '@pulse/app-kit';
import { Icon } from '../icons';
import Timeline from '../Timeline';
import { openPrompt, RECORD_NOW } from '../session';
import { useStore } from '../state';
import { theme } from '../theme';
import { RoundButton, s } from '../ui';

export default function MyClips() {
  const { top, bottom } = useSafeAreaInsets();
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
      <View style={{ paddingHorizontal: theme.space.md }}>
        <RoundButton icon="chevron" label="Back" style={{ backgroundColor: theme.color.surface }}
          onPress={() => router.canGoBack() ? router.back() : router.replace('/')} />
      </View>
      <Timeline now={now}>
        <Text style={[s.hero, { marginTop: theme.space.md }]}>My clips</Text>
      </Timeline>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="New video"
        onPress={() => openPrompt(RECORD_NOW)}
        style={({ pressed }) => [styles.film, { bottom: bottom + theme.space.md, opacity: pressed ? 0.8 : 1 }]}
      >
        <Icon name="camera" size={28} color={theme.color.accentText} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  film: {
    position: 'absolute', right: theme.space.lg, width: 64, height: 64,
    alignItems: 'center', justifyContent: 'center',
    borderRadius: theme.radius.pill, backgroundColor: theme.color.accent, borderWidth: 2, borderColor: theme.color.bg,
  },
});
