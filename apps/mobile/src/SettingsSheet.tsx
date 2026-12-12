import { useState } from 'react';
import { Modal, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EXPIRY_SECONDS, type PromptMessage } from '@pulse/shared';
import { randomId, serverNow, withDeviceTimes } from '@pulse/app-kit';
import { getState, setSettings, setState, useStore } from './state';
import { reconnect, registerDevice, resyncClock } from './session';
import { startSystemCountdown } from './countdown';
import { Button, Card, Dot, s } from './ui';
import { retryNow, useClips } from './uploads';
import { theme } from './theme';

export default function SettingsSheet({ onClose }: { onClose: () => void }) {
  const retries = useClips().filter((clip) => clip.state === 'failed' || clip.state === 'rejected');
  const st = useStore((x) => x);
  const [url, setUrl] = useState(st.settings.serverUrl);
  const [key, setKey] = useState(st.settings.key);
  const [name, setName] = useState(st.settings.deviceName);
  const [msg, setMsg] = useState<string | null>(null);

  async function save() {
    setSettings({ serverUrl: url.trim(), key: key.trim(), deviceName: name.trim() });
    setMsg('Connecting…');
    await reconnect();
    setMsg(getState().lastError ?? 'Saved');
  }

  async function sync() {
    try { await resyncClock(); await registerDevice(getState().joined); setMsg('Clock synced'); }
    catch (e) { setMsg(String(e)); }
  }

  /** A local prompt 10 s ahead: tests the in-app and system countdowns with no server. */
  function testCountdown() {
    const now = serverNow(getState().clockOffsetMs);
    const p: PromptMessage = { promptId: `test-${randomId()}`, kind: 'random', label: 'Test pulse', showAt: now + 15_000, expiresAt: now + EXPIRY_SECONDS * 1000 };
    setState({ lastPrompt: p });
    startSystemCountdown(withDeviceTimes(p, getState().clockOffsetMs));
    onClose();
    router.push({ pathname: '/prompt/[id]', params: { id: p.promptId } });
  }

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: theme.color.scrim }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close settings" />
        <SafeAreaView edges={['bottom']} style={{
          maxHeight: '90%', backgroundColor: theme.color.surface,
          borderTopLeftRadius: theme.radius.sheet, borderTopRightRadius: theme.radius.sheet,
        }}>
          <View style={{ width: 36, height: 4, borderRadius: 2, alignSelf: 'center', marginTop: theme.space.sm, backgroundColor: theme.color.textDim }} />
          <View style={[s.row, s.pad, { justifyContent: 'space-between' }]}>
            <Text style={s.title}>Settings</Text>
            <Pressable hitSlop={12} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close settings">
              <Text style={s.title}>✕</Text>
            </Pressable>
          </View>
          <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={[s.pad, { paddingTop: 0, gap: theme.space.gap }]}>
            <Card style={{ gap: theme.space.sm }}>
              <Field label="Server address" value={url} onChange={setUrl} />
              <Field label="Key" value={key} onChange={setKey} />
              <Field label="Device name" value={name} onChange={setName} />
              <Button title="Save and reconnect" onPress={save} />
              {msg && <Text style={s.dim}>{msg}</Text>}
            </Card>
            <Card style={{ gap: 6 }}>
              <View style={s.row}><Dot on={st.connected} /><Text style={s.body}>{st.connected ? 'WebSocket connected' : 'WebSocket down'}</Text></View>
              <Text style={s.dim}>Device id: {st.deviceId}</Text>
              <Text style={s.dim}>Joined: {String(st.joined)} · registered: {String(st.registered)}</Text>
              <Text style={s.dim}>Clock offset: {st.clockOffsetMs} ms · best round trip: {st.bestRoundTripMs ?? '–'} ms</Text>
              {st.lastError && <Text style={[s.dim, { color: theme.color.danger }]}>{st.lastError}</Text>}
              <Button title="Sync clock" kind="ghost" onPress={sync} />
            </Card>
            <Card style={[s.row, { justifyContent: 'space-between' }]}>
              <Text style={s.body}>Group videos by event</Text>
              <Switch
                accessibilityLabel="Group videos by event"
                value={st.settings.groupVideosByEvent}
                onValueChange={(groupVideosByEvent) => setSettings({ groupVideosByEvent })}
              />
            </Card>
            <Card style={[s.row, { justifyContent: 'space-between' }]}>
              <Text style={s.body}>Keep screen awake</Text>
              <Switch value={st.settings.keepAwake} onValueChange={(v) => setSettings({ keepAwake: v })} />
            </Card>
            {retries.map((clip) => (
              <Card key={clip.id} style={{ gap: theme.space.sm }}>
                <Text style={s.dim}>{new Date(clip.recordedAt).toLocaleTimeString()} · {clip.error}</Text>
                <Button title="Retry upload" kind="ghost" onPress={() => retryNow(clip.id)} />
              </Card>
            ))}
            <Button title="Test countdown (15 s)" kind="ghost" onPress={testCountdown} />
            <Button title="Forget joined state" kind="danger" onPress={() => setState({ joined: false, filmed: [], lastPrompt: null })} />
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.dim}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        autoCapitalize="none"
        autoCorrect={false}
        style={{ color: theme.color.text, backgroundColor: theme.color.surfaceHigh, borderRadius: theme.radius.md, padding: theme.space.gap, minHeight: 44, fontSize: theme.font.body }}
        placeholderTextColor={theme.color.textDim}
      />
    </View>
  );
}
