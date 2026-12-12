import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Icon } from './icons';
import { openPrompt, RECORD_NOW } from './session';
import { useStore } from './state';
import { theme } from './theme';
import { useThumbnail } from './thumbnail';
import { Button, Dot, UploadBadges, s } from './ui';
import { useClips } from './uploads';

const { color, space, radius } = theme;

function left(ms: number) {
  const secs = Math.ceil(ms / 1000);
  return secs > 90 ? `${Math.ceil(secs / 60)} min left` : `${secs} s left`;
}

export default function PulseCard({ now, onJoin }: { now: number; onJoin: () => void }) {
  const { joined, connected, lastPrompt, filmed, lastError } = useStore((st) => st);
  const clip = useClips().findLast((c) => c.promptId === lastPrompt?.promptId);
  const frame = useThumbnail(clip?.fileUri, clip?.durationMs ?? 0);

  if (!joined) return (
    <View style={[styles.card, { borderColor: color.accent }]}>
      <Text style={s.subtitle}>Festival Pulse</Text>
      <Text style={[s.dim, styles.line]}>Film the moment. Win the night.</Text>
      <Button title="Join now" arrow onPress={onJoin} />
    </View>
  );

  const open = lastPrompt && !filmed.includes(lastPrompt.promptId) && now < lastPrompt.expiresAt ? lastPrompt : null;
  if (open) return (
    <Pressable
      accessibilityRole="button"
      onPress={() => openPrompt(open.promptId)}
      style={({ pressed }) => [styles.card, s.row, styles.open, pressed && { opacity: 0.85 }]}
    >
      <View style={{ flex: 1 }}>
        <Text style={[s.subtitle, { color: color.accentText }]}>Film now</Text>
        <Text style={{ color: color.accentText, fontSize: theme.font.small }}>
          {now < open.showAt ? `${open.label} · starts in ${Math.ceil((open.showAt - now) / 1000)} s` : left(open.expiresAt - now)}
        </Text>
      </View>
      <Icon name="arrow" color={color.accentText} />
    </Pressable>
  );

  if (clip) return (
    <Pressable onPress={() => router.push('/clips')} style={({ pressed }) => [styles.card, s.row, { gap: space.md }, pressed && { opacity: 0.85 }]}>
      <View style={styles.thumb}>{frame && <Image source={frame} style={StyleSheet.absoluteFill} />}</View>
      <View style={{ flex: 1, gap: space.sm }}>
        <Text style={s.subtitle}>Your clip is in the raffle</Text>
        <UploadBadges state={clip.state} late={clip.late} />
        <Text style={s.link}>My clips →</Text>
      </View>
    </Pressable>
  );

  return (
    <View style={[styles.card, s.row, { gap: space.md }]}>
      <Pressable style={{ flex: 1 }} onPress={() => router.push('/clips')} accessibilityRole="button">
        <View style={s.row}>
          <Text style={s.subtitle}>You’re in</Text>
          <Dot on={connected} />
        </View>
        <Text style={[s.dim, { marginTop: 2 }]}>{connected ? 'Keep your phone close.' : lastError ?? 'Connecting…'}</Text>
        <Text style={[s.link, { marginTop: space.sm }]}>My clips →</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Record now"
        onPress={() => openPrompt(RECORD_NOW)}
        style={({ pressed }) => [styles.record, pressed && { opacity: 0.8 }]}
      >
        <Icon name="camera" color={color.accentText} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: space.md, backgroundColor: color.surface, borderRadius: radius.md, borderWidth: 1, borderColor: color.border, padding: space.md },
  line: { marginTop: 2, marginBottom: space.gap },
  open: { backgroundColor: color.accent, borderColor: color.accent },
  thumb: { width: 54, aspectRatio: 9 / 16, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: '#140A22' },
  record: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
});
