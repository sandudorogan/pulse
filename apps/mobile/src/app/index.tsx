import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { serverNow } from '@pulse/app-kit';
import JoinCard from '../JoinCard';
import SettingsSheet from '../SettingsSheet';
import Timeline from '../Timeline';
import { openPrompt, RECORD_NOW } from '../session';
import { useStore } from '../state';
import { theme } from '../theme';
import { Dot, s } from '../ui';

export default function Home() {
  const { connected, joined, lastPrompt, filmed, clockOffsetMs, lastError } = useStore((st) => st);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [now, setNow] = useState(() => serverNow(clockOffsetMs));

  useFocusEffect(useCallback(() => {
    const tick = () => setNow(serverNow(clockOffsetMs));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [clockOffsetMs]));
  useFocusEffect(useCallback(() => () => setSettingsOpen(false), []));
  const open = lastPrompt && !filmed.includes(lastPrompt.promptId) && now < lastPrompt.expiresAt ? lastPrompt : null;

  return (
    <SafeAreaView style={s.screen}>
      <View style={[s.row, s.pad]}>
        <Text style={[s.hero, { flex: 1, color: theme.color.accent }]}>NIBIRU</Text>
        <Dot on={connected} />
        <Text style={s.dim}>{connected ? 'Live' : 'Offline'}</Text>
        <Pressable style={styles.settings} hitSlop={4} accessibilityRole="button" accessibilityLabel="Settings" onPress={() => setSettingsOpen(true)}>
          <Text style={s.title}>⚙︎</Text>
        </Pressable>
      </View>
      <Timeline now={now}>
        <JoinCard />
        {joined && (
          <Pressable accessibilityRole="button" style={styles.prompt} onPress={() => openPrompt(open?.promptId ?? RECORD_NOW)}>
            <Text style={[s.buttonText, { color: theme.color.accentText }]}>{open ? 'A moment is open · Record now →' : 'Record now →'}</Text>
          </Pressable>
        )}
        {lastError && !connected && <Text style={[s.dim, { color: theme.color.danger }]}>{lastError}</Text>}
      </Timeline>
      {settingsOpen && <SettingsSheet onClose={() => setSettingsOpen(false)} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  settings: {
    width: 40, height: 40, borderRadius: theme.radius.md, backgroundColor: theme.color.surface,
    alignItems: 'center', justifyContent: 'center',
  },
  prompt: { padding: theme.space.md, borderRadius: theme.radius.md, backgroundColor: theme.color.accent },
});
