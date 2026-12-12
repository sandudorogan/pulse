import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Svg, { Path, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { serverNow } from '@pulse/app-kit';
import JoinCard from '../JoinCard';
import SettingsSheet from '../SettingsSheet';
import Timeline from '../Timeline';
import { openPrompt, RECORD_NOW } from '../session';
import { useStore } from '../state';
import { theme } from '../theme';
import { s } from '../ui';

export default function Home() {
  const { top, bottom } = useSafeAreaInsets();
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
    <View style={s.screen}>
      <View style={[s.row, styles.header, { paddingTop: top + theme.space.sm }]}>
        <Text style={[s.hero, styles.logo]}>NIBIRU</Text>
        <Pressable style={styles.settings} hitSlop={4} accessibilityRole="button" accessibilityLabel="Settings" onPress={() => setSettingsOpen(true)}>
          <Text style={s.title}>⚙︎</Text>
        </Pressable>
      </View>
      <Timeline now={now}>
        <JoinCard />
        {lastError && !connected && <Text style={[s.dim, { color: theme.color.danger }]}>{lastError}</Text>}
      </Timeline>
      {joined && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={open ? 'Record open moment' : 'Record now'}
          onPress={() => openPrompt(open?.promptId ?? RECORD_NOW)}
          style={({ pressed }) => [styles.record, { bottom: bottom + theme.space.md, opacity: pressed ? 0.8 : 1 }]}
        >
          <Svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke={theme.color.accentText} strokeWidth={2} strokeLinejoin="round">
            <Rect x={2} y={5} width={14} height={14} rx={3} />
            <Path d="M16 10 22 6v12l-6-4" />
          </Svg>
          {open && <Text style={styles.label}>Film now</Text>}
        </Pressable>
      )}
      {settingsOpen && <SettingsSheet onClose={() => setSettingsOpen(false)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: theme.space.lg, paddingBottom: theme.space.md },
  logo: { flex: 1, color: theme.color.accent },
  settings: {
    width: 40, height: 40, borderRadius: theme.radius.md, backgroundColor: theme.color.surface,
    alignItems: 'center', justifyContent: 'center',
  },
  record: {
    position: 'absolute', right: theme.space.lg, height: 64, paddingHorizontal: theme.space.md,
    flexDirection: 'row', alignItems: 'center', gap: theme.space.sm,
    borderRadius: theme.radius.pill, backgroundColor: theme.color.accent, borderWidth: 2, borderColor: theme.color.bg,
  },
  label: { color: theme.color.accentText, fontSize: theme.font.body, fontWeight: '700' },
});
