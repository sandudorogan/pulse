import { randomUUID } from 'expo-crypto';
import { useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import * as Store from 'expo-secure-store';
import { useEffect, useReducer, useState } from 'react';
import { AppState, Button, Linking, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Settings } from '../lib/api';
import { register } from '../lib/clock';
import { openQueue } from '../lib/segments';
import { accent, styles as s } from '../lib/theme';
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
      } catch (e) {
        if (!active) return;
        fail(String(e));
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
    if (video && offset === undefined) return !error && <Text style={s.text}>Syncing with Mac…</Text>;
    if (!camera || (video && !mic)) return null;
    const permission = !camera.granted ? camera : video ? mic : null;
    if (permission && !permission.granted) {
      if (!permission.canAskAgain)
        return <Button color={accent} title="Open iPhone Settings" onPress={Linking.openSettings} />;
      return camera.granted ? <Button color={accent} title="Allow microphone" onPress={askMic} /> :
        <Button color={accent} title="Allow camera" onPress={askCamera} />;
    }
    return video && offset !== undefined ? <Recorder offset={offset} queue={queue} recording={locked} lock={lock} /> :
      <Schedule settings={config} />;
  }

  return <SafeAreaView style={s.screen}>
    <View style={s.row}>
      <Text style={s.title}>Pulse Master</Text>
      {settings && !editing && <Button color={accent} title="Settings" disabled={locked} onPress={() => edit(true)} />}
    </View>
    {!settings || editing ? <SettingsForm initial={settings ?? undefined} save={save} cancel={() => edit(false)} /> : <>
      <View style={s.row}>
        <Button color={accent} title="Schedule" disabled={locked || !video} onPress={() => switchMode(false)} />
        <Button color={accent} title="Recorder" disabled={locked || video} onPress={() => switchMode(true)} />
      </View>
      {!!error && <View style={s.row}>
        <Text style={[s.text, s.panel]}>{error}</Text>
        <Button color={accent} title="Retry" onPress={retry} />
      </View>}
      {content(settings)}
    </>}
  </SafeAreaView>;
}
