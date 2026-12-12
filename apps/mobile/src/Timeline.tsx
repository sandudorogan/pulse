import { useEffect, useState, type ReactNode } from 'react';
import { AppState, FlatList, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { createVideoPlayer, type VideoThumbnail } from 'expo-video';
import { useIsFocused } from 'expo-router';
import type { ScheduleSlot } from '@pulse/shared';
import { api } from './session';
import { useStore } from './state';
import { readJsonArray, writeJson } from './storage';
import { theme } from './theme';
import { Card, s } from './ui';
import { useClips, type QueuedClip } from './uploads';

const FILE = 'pulse-schedule.json';
const { color, space, font, radius } = theme;

function useSchedule() {
  const [slots, setSlots] = useState(() => readJsonArray<ScheduleSlot>(FILE));
  const { serverUrl, key } = useStore((st) => st.settings);

  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return;
    let request = 0;
    async function refresh() {
      const current = ++request;
      const list = await api.schedule().catch(() => null);
      if (list && current === request) {
        setSlots(list);
        writeJson(FILE, list);
      }
    }
    void refresh();
    const timer = setInterval(refresh, 60_000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => {
      request++;
      clearInterval(timer);
      sub.remove();
    };
  }, [focused, serverUrl, key]);

  return slots;
}

function time(ms: number) {
  return new Date(ms).toTimeString().slice(0, 5);
}

export default function Timeline({ now, children }: { now: number; children: ReactNode }) {
  const slots = useSchedule();
  const clips = useClips();
  const rows = [
    ...slots.map((slot) => ({ key: 'slot-' + slot.id, at: slot.startsAt, slot })),
    ...clips.map((clip) => ({ key: 'clip-' + clip.id, at: clip.recordedAt, clip })),
    { key: 'now', at: now },
  ].sort((a, b) => a.at - b.at);

  return (
    <FlatList
      data={rows}
      contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 96 }}
      ListHeaderComponent={
        <View style={{ gap: space.gap, marginBottom: space.gap }}>
          {children}
          <Text style={s.title}>Tonight</Text>
          {!slots.length && !clips.length && <Text style={s.dim}>The timetable shows up here once the organisers publish it.</Text>}
        </View>
      }
      renderItem={({ item, index }) => (
        <View style={styles.row}>
          <Text style={[s.dim, styles.time]}>{time(item.at)}</Text>
          <View style={styles.track}>
            <View style={[styles.line, index === 0 && { top: 10 }, index === rows.length - 1 && { height: 10 }]} />
            <View style={[styles.marker, item.key === 'now' && styles.current]}>
              <View style={[styles.dot, 'slot' in item && { backgroundColor: color.text }]} />
            </View>
          </View>
          <View style={{ flex: 1 }}>
            {'slot' in item ? <Slot slot={item.slot} active={item.at <= now && now < item.slot.endsAt} />
              : 'clip' in item ? <Clip clip={item.clip} />
              : <View style={s.row}>
                  <Text style={[styles.title, { color: color.accent }]}>Now</Text>
                  <View style={{ flex: 1, height: 1, backgroundColor: color.accent }} />
                </View>}
          </View>
        </View>
      )}
    />
  );
}

function Slot({ slot, active }: { slot: ScheduleSlot; active: boolean }) {
  return (
    <Card style={[{ padding: space.gap, gap: space.xs }, active && { borderColor: color.accent }]}>
      <Text style={styles.overline}>{slot.stage}</Text>
      <Text style={styles.title}>{slot.artist}</Text>
      <Text style={s.dim}>
        {time(slot.startsAt)}–{time(slot.endsAt)}
        {slot.endGuessed && <Text style={{ color: color.gold }}> ?</Text>}
      </Text>
    </Card>
  );
}

function Clip({ clip }: { clip: QueuedClip }) {
  const { fileUri, durationMs, label } = clip;
  const [frame, setFrame] = useState<VideoThumbnail>();

  useEffect(() => {
    const player = createVideoPlayer(null);
    let released = false;
    function release() {
      if (released) return;
      released = true;
      sub.remove();
      player.release();
    }
    const sub = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') return release();
      if (status !== 'readyToPlay') return;
      player.generateThumbnailsAsync([durationMs / 2000], { maxWidth: 640 })
        .then(([image]) => setFrame(image))
        .catch(console.warn)
        .finally(release);
    });
    player.replaceAsync(fileUri).catch(release);
    return release;
  }, [fileUri, durationMs]);

  const seconds = Math.round(durationMs / 1000);
  return (
    <View style={styles.clip} accessible accessibilityLabel={`Video ${label}, ${seconds} seconds`}>
      {frame && <Image source={frame} style={StyleSheet.absoluteFill} />}
      {!!label && <Text style={[styles.caption, styles.title]} numberOfLines={1}>{label}</Text>}
      <Text style={[styles.caption, styles.duration]}>{clip.late && 'Late · '}0:{String(seconds).padStart(2, '0')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm, paddingBottom: space.md },
  time: { fontSize: font.caption, fontVariant: ['tabular-nums'], lineHeight: 20 },
  track: { alignItems: 'center' },
  line: { position: 'absolute', top: 0, bottom: -space.md, width: 2, backgroundColor: color.border },
  marker: {
    width: 20, height: 20, borderRadius: radius.pill, backgroundColor: color.bg,
    alignItems: 'center', justifyContent: 'center',
  },
  current: { borderWidth: 2, borderColor: color.accent },
  dot: { width: 12, height: 12, borderRadius: radius.pill, backgroundColor: color.accent },
  title: { color: color.text, fontSize: font.body, fontWeight: '700' },
  overline: { color: color.textDim, fontSize: font.caption, fontWeight: '700', textTransform: 'uppercase' },
  clip: {
    aspectRatio: 1.8, backgroundColor: color.surfaceHigh, borderRadius: radius.md, overflow: 'hidden',
    flexDirection: 'row', alignItems: 'flex-end', padding: space.sm, gap: space.sm,
  },
  caption: {
    backgroundColor: color.scrim, borderRadius: radius.sm, overflow: 'hidden',
    paddingHorizontal: space.sm, paddingVertical: space.xs, flexShrink: 1,
  },
  duration: { marginLeft: 'auto', color: color.text, fontSize: font.caption, fontWeight: '600', flexShrink: 0 },
});
