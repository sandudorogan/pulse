// Home: a festival-app style home with the Join Festival Pulse card.
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStore } from '../state';
import { openPrompt } from '../session';
import { serverNow } from '@pulse/app-kit';
import { Button, Card, Dot, s } from '../ui';
import { theme } from '../theme';

const LINEUP = [
  { time: '22:00', stage: 'Main Stage', artist: 'Headliner' },
  { time: '23:30', stage: 'Forest', artist: 'Late set' },
  { time: '01:00', stage: 'Main Stage', artist: 'Closing act' },
];

export default function Home() {
  const joined = useStore((st) => st.joined);
  const connected = useStore((st) => st.connected);
  const lastPrompt = useStore((st) => st.lastPrompt);
  const filmed = useStore((st) => st.filmed);
  const offset = useStore((st) => st.clockOffsetMs);
  const lastError = useStore((st) => st.lastError);

  const promptOpen =
    lastPrompt && !filmed.includes(lastPrompt.promptId) && serverNow(offset) < lastPrompt.expiresAt;

  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={[s.pad, { gap: theme.space.lg }]}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          {/* Long press on the logo opens the hidden settings screen. */}
          <Pressable onLongPress={() => router.push('/settings')} delayLongPress={800}>
            <Text style={[s.hero, { color: theme.color.accent }]}>NIBIRU</Text>
          </Pressable>
          <View style={s.row}>
            <Dot on={connected} />
            <Text style={s.dim}>{connected ? 'Live' : 'Offline'}</Text>
          </View>
        </View>

        {!joined ? (
          <Card style={{ gap: theme.space.md, borderColor: theme.color.accent }}>
            <Text style={s.title}>Festival Pulse</Text>
            <Text style={s.body}>Film the moment. Win the night.</Text>
            <Button title="Join now →" onPress={() => router.push('/join')} />
          </Card>
        ) : (
          <Card style={{ gap: theme.space.sm }}>
            {promptOpen && (
              <Pressable onPress={() => openPrompt(lastPrompt.promptId)} style={{ backgroundColor: theme.color.accent, borderRadius: theme.radius.md, padding: theme.space.md }}>
                <Text style={[s.title, { color: theme.color.accentText }]}>Film now →</Text>
                <Text style={{ color: theme.color.accentText }}>{lastPrompt.label}</Text>
              </Pressable>
            )}
            <View style={s.row}><Dot on={connected} /><Text style={s.title}>You're in</Text></View>
            <Text style={s.dim}>Keep your phone close.</Text>
            {lastPrompt && (
              <Text style={s.body}>
                Last pulse: {lastPrompt.label}
                {filmed.includes(lastPrompt.promptId) ? ' · filmed ✓' : ''}
              </Text>
            )}
            <Button title="My clips →" kind="ghost" onPress={() => router.push('/clips')} />
          </Card>
        )}

        {lastError && !connected && <Text style={[s.dim, { color: theme.color.danger }]}>{lastError}</Text>}

        <Text style={s.title}>Tonight</Text>
        {LINEUP.map((l) => (
          <Card key={l.time} style={{ flexDirection: 'row', gap: theme.space.md }}>
            <Text style={[s.body, { fontWeight: '800', width: 56 }]}>{l.time}</Text>
            <View>
              <Text style={s.body}>{l.artist}</Text>
              <Text style={s.dim}>{l.stage}</Text>
            </View>
          </Card>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
