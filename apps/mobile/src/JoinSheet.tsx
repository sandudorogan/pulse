import { useEffect, useState } from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { Camera } from 'expo-camera';
import { ensureAndroidChannel, joinFestival } from './session';
import { PulseCountdown } from '../modules/pulse-countdown';
import { Icon, type IconName } from './icons';
import { Button, Sheet, s } from './ui';
import { theme } from './theme';

const { color, space } = theme;

type Perm = 'notifications' | 'camera' | 'microphone';
type Granted = Partial<Record<Perm, boolean>>;

const rows: [Perm, IconName, string, string][] = [
  ['notifications', 'bell', 'Notifications', 'So the countdown reaches you'],
  ['camera', 'camera', 'Camera', 'To film the moment'],
  ['microphone', 'mic', 'Microphone', 'To catch the sound'],
];

async function check(): Promise<Granted> {
  const [n, c, m] = await Promise.all([
    Notifications.getPermissionsAsync(), Camera.getCameraPermissionsAsync(), Camera.getMicrophonePermissionsAsync(),
  ]);
  return { notifications: n.granted, camera: c.granted, microphone: m.granted };
}

export default function JoinSheet({ onClose }: { onClose: () => void }) {
  const [granted, setGranted] = useState<Granted>({});
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);

  useEffect(() => { void check().then(setGranted).catch(() => {}); }, []);

  async function join() {
    setBusy(true);
    setError(null);
    try {
      // Android: the channel must exist before the permission dialog.
      await ensureAndroidChannel();
      const n = await Notifications.requestPermissionsAsync();
      const c = await Camera.requestCameraPermissionsAsync();
      const m = await Camera.requestMicrophonePermissionsAsync();
      const next = { notifications: n.granted, camera: c.granted, microphone: m.granted };
      setGranted(next);
      if (!Object.values(next).every(Boolean)) return setRefused(true);
      await joinFestival();
      const canPromote = Platform.OS !== 'android' || !PulseCountdown || PulseCountdown.canPromote();
      if (canPromote) onClose();
      else setJoined(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet onClose={onClose}>
      <View style={{ paddingHorizontal: space.md, paddingBottom: space.md }}>
        <Text style={s.title}>{joined ? 'You’re in' : 'Join Festival Pulse'}</Text>
        <Text style={[s.body, { color: color.textDim, marginTop: 6, marginBottom: space.sm }]}>
          {joined
            ? 'Keep your phone close. Optional: show the countdown in the status bar.'
            : 'Now and then your phone counts down. Film up to 10 seconds with everyone else and you’re in the raffle.'}
        </Text>
        {!joined && rows.map(([perm, icon, name, why]) => {
          const tint = refused && !granted[perm] ? color.danger : color.text;
          return (
            <View key={perm} style={styles.perm}>
              <Icon name={icon} size={20} color={tint} />
              <View style={{ flex: 1 }}>
                <Text style={[s.body, { fontWeight: '700', color: tint }]}>{name}</Text>
                <Text style={s.dim}>{why}</Text>
              </View>
              {granted[perm] && <Icon name="check" size={20} color={color.ok} />}
            </View>
          );
        })}
        {!joined && (
          <Text style={[s.body, { color: color.textDim, marginTop: space.md }]}>
            Nibiru and its artists may use your clips in promotional materials.
          </Text>
        )}
        {error && <Text style={[s.dim, { color: color.danger, marginTop: space.sm }]}>{error}</Text>}
        <View style={{ gap: space.gap, marginTop: 20 }}>
          {joined ? (
            <>
              <Button title="Allow live updates" kind="ghost" onPress={() => PulseCountdown?.openPromotionSettings()} />
              <Button title="Done" onPress={onClose} />
            </>
          ) : refused ? (
            <>
              <Button title="Open settings" arrow onPress={() => Linking.openSettings()} />
              <Button title={busy ? 'Checking…' : 'Try again'} kind="ghost" disabled={busy} onPress={join} />
            </>
          ) : (
            <Button title={busy ? 'Joining…' : 'Join now'} arrow disabled={busy} onPress={join} />
          )}
        </View>
        {!joined && (
          <Text style={[s.dim, { fontSize: theme.font.caption, textAlign: 'center', marginTop: space.gap }]}>
            By joining you agree to this and accept the raffle rules.
          </Text>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  perm: {
    flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 13,
    borderBottomWidth: 1, borderBottomColor: color.border,
  },
});
