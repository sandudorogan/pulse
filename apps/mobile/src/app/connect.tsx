// pulse://connect?server=https://…&key=…&name=… (from scripts/connect-qr.ts) points this phone at a
// server. It asks first, so a stranger's QR code cannot send someone's clips elsewhere.
import { useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { reconnect } from '../session';
import { setSettings } from '../state';
import { theme } from '../theme';
import { Button, Card, s } from '../ui';

function parseServer(raw?: string): URL | null {
  try {
    const url = new URL(raw ?? '');
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}

export default function Connect() {
  const { server, key, name } = useLocalSearchParams<{ server?: string; key?: string; name?: string }>();
  const url = parseServer(server);
  const [busy, setBusy] = useState(false);
  const home = () => router.replace('/');

  async function connect() {
    if (!url || !key) return;
    setBusy(true);
    setSettings({
      serverUrl: url.origin,
      key,
      ...(name?.trim() ? { deviceName: name.trim().slice(0, 40) } : {}),
    });
    await reconnect().catch(() => {});
    home();
  }

  return (
    <SafeAreaView style={[s.screen, { padding: theme.space.lg, justifyContent: 'center' }]}>
      <Card style={{ gap: theme.space.gap }}>
        {url && key ? (
          <>
            <Text style={s.title}>Connect to this server?</Text>
            <Text style={s.body}>{url.host}</Text>
            {!!name?.trim() && <Text style={s.dim}>Your clips will show as {name.trim()}.</Text>}
            <Text style={s.dim}>Your next clips upload there, and you see everyone else's.</Text>
            <View style={{ gap: theme.space.sm }}>
              <Button title={busy ? 'Connecting…' : 'Connect'} onPress={connect} disabled={busy} />
              <Button title="Cancel" kind="ghost" onPress={home} disabled={busy} />
            </View>
          </>
        ) : (
          <>
            <Text style={s.title}>This link is not complete</Text>
            <Text style={s.dim}>Scan the Pulse QR code again.</Text>
            <Button title="Back to home" kind="ghost" onPress={home} />
          </>
        )}
      </Card>
    </SafeAreaView>
  );
}
