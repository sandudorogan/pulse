// Join: explain the raffle, ask notifications, camera and microphone in order.
import { useState } from 'react';
import { Linking, Platform, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import { Camera } from 'expo-camera';
import { ensureAndroidChannel, joinFestival } from '../session';
import { PulseCountdown } from '../../modules/pulse-countdown';
import { Button, Card, s } from '../ui';
import { theme } from '../theme';

type Missing = 'notifications' | 'camera' | 'microphone';

export default function Join() {
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState<Missing[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function onJoin() {
    setBusy(true);
    setError(null);
    try {
      // Android: the channel must exist before the permission dialog.
      await ensureAndroidChannel();
      const n = await Notifications.requestPermissionsAsync();
      const c = await Camera.requestCameraPermissionsAsync();
      const m = await Camera.requestMicrophonePermissionsAsync();
      const miss: Missing[] = [];
      if (!n.granted) miss.push('notifications');
      if (!c.granted) miss.push('camera');
      if (!m.granted) miss.push('microphone');
      setMissing(miss);
      if (miss.length > 0) return;
      await joinFestival();
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const canPromote = Platform.OS === 'android' && PulseCountdown ? PulseCountdown.canPromote() : true;

  return (
    <SafeAreaView style={s.screen}>
      <View style={[s.pad, { flex: 1, gap: theme.space.lg, justifyContent: 'center' }]}>
        <Text style={s.hero}>Festival Pulse</Text>
        {!done ? (
          <>
            <Text style={s.body}>
              When the pulse comes, a countdown starts on every phone. At zero, film 10 seconds of what you see.
            </Text>
            <Text style={s.body}>Every clip is one entry in tonight's raffle.</Text>
            {missing.length > 0 && (
              <Card style={{ gap: theme.space.sm, borderColor: theme.color.danger }}>
                <Text style={s.body}>Still needed: {missing.join(', ')}.</Text>
                <Button title="Open settings" kind="ghost" onPress={() => Linking.openSettings()} />
              </Card>
            )}
            {error && <Text style={[s.dim, { color: theme.color.danger }]}>{error}</Text>}
            <Button title={busy ? 'Joining…' : 'Join now'} onPress={onJoin} disabled={busy} />
            <Text style={s.dim}>
              By joining you agree that your clips may be shown in the festival aftermovie, and to the raffle rules.
            </Text>
          </>
        ) : (
          <>
            <Text style={s.title}>You are in.</Text>
            <Text style={s.body}>Keep the app open tonight. We will buzz you when the pulse comes.</Text>
            {!canPromote && (
              <Card style={{ gap: theme.space.sm }}>
                <Text style={s.dim}>Optional: show the countdown in the status bar.</Text>
                <Button title="Allow live updates" kind="ghost" onPress={() => PulseCountdown?.openPromotionSettings()} />
              </Card>
            )}
            <Button title="Done" onPress={() => router.back()} />
          </>
        )}
      </View>
    </SafeAreaView>
  );
}
