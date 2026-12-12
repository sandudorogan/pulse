// Profile tab: who this phone is in Pulse, its clips, the clock sync and the settings sheet.
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Icon, type IconName } from './icons';
import { getState, useStore } from './state';
import { registerDevice, resyncClock } from './session';
import { useClips } from './uploads';
import { theme } from './theme';
import { Dot, s } from './ui';

const { color, space, radius, font } = theme;

export default function Profile({ onSettings }: { onSettings: () => void }) {
  const name = useStore((st) => st.settings.deviceName);
  const joined = useStore((st) => st.joined);
  const connected = useStore((st) => st.connected);
  const offset = useStore((st) => st.clockOffsetMs);
  const roundTrip = useStore((st) => st.bestRoundTripMs);
  const clips = useClips().length;
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  async function sync() {
    setSyncing(true);
    setSyncMsg(null);
    try {
      await resyncClock();
      await registerDevice(getState().joined);
      setSyncMsg('Synced');
    } catch (e) {
      setSyncMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setSyncing(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md, paddingBottom: space.xl }}>
      <View style={[s.row, { gap: space.md }]}>
        <View style={styles.avatar}><Text style={styles.initial}>{(name.trim()[0] ?? '?').toUpperCase()}</Text></View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={s.title} numberOfLines={1}>{name}</Text>
          <View style={s.row}>
            <Dot on={connected} />
            <Text style={s.dim}>{joined ? 'In Pulse' : 'Not in Pulse yet'} · {connected ? 'online' : 'offline'}</Text>
          </View>
        </View>
      </View>

      <Text style={[s.overline, { color: color.textDim, marginTop: space.sm }]}>Pulse</Text>
      <View style={styles.group}>
        <Row icon="film" title="My clips" detail={clips === 1 ? '1 clip' : `${clips} clips`} onPress={() => router.push('/clips')} />
        <View style={styles.sep} />
        <Row
          icon="clock"
          title="Sync clock"
          detail={syncMsg ?? `Offset ${offset} ms${roundTrip != null ? ` · round trip ${roundTrip} ms` : ''}`}
          onPress={sync}
          busy={syncing}
        />
        <View style={styles.sep} />
        <Row icon="user" title="Settings" detail="Server, device name, tests" onPress={onSettings} />
      </View>
    </ScrollView>
  );
}

function Row({ icon, title, detail, onPress, busy }: { icon: IconName; title: string; detail: string; onPress: () => void; busy?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [s.row, styles.rowBox, pressed && { backgroundColor: color.surfaceHigh }]}
    >
      <View style={styles.icon}><Icon name={icon} size={18} color={color.accentText} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[s.body, { fontWeight: '700' }]}>{title}</Text>
        <Text style={s.dim} numberOfLines={1}>{detail}</Text>
      </View>
      {busy ? <ActivityIndicator color={color.accent} /> : <Icon name="arrow" size={18} color={color.textDim} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
  initial: { color: color.accentText, fontSize: font.title, fontWeight: '900' },
  group: { backgroundColor: color.surface, borderRadius: radius.md, borderWidth: 1, borderColor: color.border, overflow: 'hidden' },
  rowBox: { paddingHorizontal: space.md, paddingVertical: 14, gap: space.gap },
  icon: { width: 34, height: 34, borderRadius: 17, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: color.border, marginLeft: space.md + 34 + space.gap },
});
