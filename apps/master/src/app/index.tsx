import { randomUUID } from 'expo-crypto';
import { useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import * as Store from 'expo-secure-store';
import { useEffect, useReducer, useState } from 'react';
import { AppState, Linking, Modal, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Settings } from '../lib/api';
import { register } from '../lib/clock';
import { openQueue } from '../lib/segments';
import { PrimaryButton, SecondaryButton, Segmented } from '../Controls';
import { colors, gap, styles as s } from '../lib/theme';
import { Recorder } from '../Recorder';
import { Schedule } from '../Schedule';
import { SettingsForm } from '../SettingsForm';

function deviceId() {
  const saved = Store.getItem('deviceId');
  if (saved) return saved;
  const id = randomUUID();
  Store.setItem('deviceId', id);
  return id;
}

export default function Home() {
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const [id] = useState(deviceId);
  const [, refresh] = useReducer(n => n + 1, 0);
  const [queue] = useState(() => openQueue(id, refresh));
  const [settings, configure] = useState<Settings | null>(() => JSON.parse(Store.getItem('settings') ?? 'null'));
  const [editing, edit] = useState(false);
  const [video, switchMode] = useState(false);
  const [locked, lock] = useState(false);
  const [offset, setOffset] = useState<number>();
  const [error, fail] = useState('');
  const [attempt, retry] = useReducer(n => n + 1, 0);
  const [camera, askCamera, checkCamera] = useCameraPermissions();
  const [mic, askMic, checkMic] = useMicrophonePermissions();

  useEffect(() => {
    if (!settings) return;
    let active = true;
    const config = settings;
    let timer: ReturnType<typeof setTimeout>;
    let syncing = false;
    async function sync() {
      if (syncing) return;
      syncing = true;
      clearTimeout(timer);
      fail('');
      try {
        const value = await register(config, id);
        if (!active) return;
        setOffset(value);
        queue.connect(config);
      } catch {
        if (!active) return;
        fail('Sync failed. Check Wi-Fi and Mac settings.');
        timer = setTimeout(sync, 15000);
      } finally {
        syncing = false;
      }
    }
    void sync();
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      void checkCamera();
      void checkMic();
      void sync();
    });
    return () => {
      active = false;
      clearTimeout(timer);
      subscription.remove();
      queue.connect();
    };
  }, [settings, id, queue, attempt, checkCamera, checkMic]);

  function save(next: Settings) {
    Store.setItem('settings', JSON.stringify(next));
    setOffset(undefined);
    configure(next);
    edit(false);
  }

  function content(config: Settings) {
    if (video && offset === undefined) return !error && <Text style={s.body}>Syncing with Mac…</Text>;
    if (!camera || (video && !mic)) return null;
    const permission = !camera.granted ? camera : video ? mic : null;
    if (permission && !permission.granted) {
      if (!permission.canAskAgain)
        return <PrimaryButton title="Open iPhone Settings" onPress={Linking.openSettings} />;
      return camera.granted ? <PrimaryButton title="Allow microphone" onPress={askMic} /> :
        <PrimaryButton title="Allow camera" onPress={askCamera} />;
    }
    return video && offset !== undefined ? <Recorder offset={offset} queue={queue} recording={locked} lock={lock} /> :
      <Schedule settings={config} />;
  }

  const status = error ? 'Offline' : offset === undefined ? 'Syncing' : 'Synced';
  const statusColor = { Offline: colors.danger, Syncing: colors.gold, Synced: colors.success };
  const tabs = <Segmented video={video} disabled={locked} onChange={switchMode} />;
  return <SafeAreaView style={s.screen}>
    <View style={[s.row, { paddingTop: gap }]}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={s.logo}>PULSE <Text style={{ color: colors.text }}>Master</Text></Text>
      {settings && landscape && <View style={{ flex: 1, minWidth: 200 }}>{tabs}</View>}
      {settings && <View style={[s.row, { gap: 8 }]}>
        <View style={[s.row, s.bar, { backgroundColor: colors.surface }]}>
          <View style={[s.dot, { backgroundColor: statusColor[status] }]} />
          <Text style={s.label}>{status}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Settings"
          hitSlop={4} disabled={locked} onPress={() => edit(true)}
          style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface,
            alignItems: 'center', justifyContent: 'center', opacity: locked ? 0.5 : 1 }}>
          <Text style={s.title}>⚙︎</Text>
        </Pressable>
      </View>}
    </View>
    {!settings ? <SettingsForm save={save} /> : <>
      {!landscape && tabs}
      {!!error && <View style={s.row}>
        <Text style={[s.error, { flex: 1 }]}>{error}</Text>
        <SecondaryButton title="Retry" onPress={retry} />
      </View>}
      {editing ? <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={() => edit(false)}>
        <SafeAreaView edges={['bottom']} style={[s.screen, { backgroundColor: colors.surface }]}>
          <SettingsForm initial={settings} save={save} cancel={() => edit(false)} />
        </SafeAreaView>
      </Modal> : content(settings)}
    </>}
  </SafeAreaView>;
}
