import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { createVideoPlayer, type VideoThumbnail } from 'expo-video';
import { router, useIsFocused } from 'expo-router';
import type { ScheduleSlot } from '@pulse/shared';
import { groupClips } from './groupClips';
import { timelineOwners, timelineRows } from './timelineRows';
import { api, scheduleEvents } from './session';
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
    function update(list: ScheduleSlot[]) {
      request++;
      setSlots(list);
      writeJson(FILE, list);
    }
    const events = scheduleEvents.addListener('schedule', update);
    async function refresh() {
      const current = ++request;
      const list = await api.schedule().catch(() => null);
      if (list && current === request) update(list);
    }
    void refresh();
    const timer = setInterval(refresh, 60_000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => {
      request++;
      clearInterval(timer);
      events.remove();
      sub.remove();
    };
  }, [focused, serverUrl, key]);

  return slots;
}

const day = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

function time(ms: number) {
  return new Date(ms).toTimeString().slice(0, 5);
}

export default function Timeline({ now, children }: { now: number; children: ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  const slots = useSchedule();
  const clips = useClips();
  const grouped = useStore((st) => st.settings.groupVideosByEvent);
  const events = useMemo(() => groupClips(slots, clips), [slots, clips]);
  const rows = timelineRows(events, grouped, now);
  const owners = grouped ? [] : timelineOwners(rows);

  return (
    <FlatList
      data={rows}
      contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: bottom + 176 }}
      ListHeaderComponent={
        <View style={{ gap: space.md, marginBottom: space.md }}>
          {children}
          <Text style={s.title}>Timeline</Text>
          {!slots.length && !clips.length && <Text style={s.dim}>The timetable shows up here once the organisers publish it.</Text>}
        </View>
      }
      renderItem={({ item, index }) => {
        const date = index === 0 || day.format(item.at) !== day.format(rows[index - 1].at);
        const past = item.at < now;
        const last = index === rows.length - 1;
        const content = 'slot' in item
          ? <Slot slot={item.slot} videos={item.videos} inline={!grouped} active={item.at <= now && now < item.slot.endsAt} />
          : 'clip' in item ? <Clip clip={item.clip} event={item.event} />
          : <View style={[s.row, grouped && { paddingLeft: space.md }]}>
              <Stamp at={now} dot={grouped} />
              <Text style={[styles.title, { color: color.accent }]}>Now</Text>
              <View style={{ flex: 1, height: 1, backgroundColor: color.accent }} />
            </View>;

        if (grouped) return (
          <View style={past && styles.past}>
            {date && <Text style={[s.dim, styles.date]}>{day.format(item.at)}</Text>}
            {content}
            {!last && <View style={[styles.line, past && styles.gray]} />}
          </View>
        );

        const event = owners[index];
        const start = !event || event !== owners[index - 1];
        const end = !event || event !== owners[index + 1];
        return (
          <View style={past && styles.past}>
            {date && <Text style={[s.dim, styles.date, { paddingLeft: space.xl }, !start && styles.surface]}>{day.format(item.at)}</Text>}
            <View style={[event && styles.surface, start && styles.start, end && styles.end]}>
              <View style={styles.entry}>
                {!('clip' in item) && <View style={[styles.dot, styles.node, past && styles.gray]} />}
                {content}
              </View>
            </View>
            {!last && end && <View style={{ height: space.lg + space.sm }} />}
            <View pointerEvents="none" style={[styles.rail, past && styles.gray]} />
          </View>
        );
      }}
    />
  );
}

function Stamp({ at, end, guessed, dot = true }: { dot?: boolean; at: number; end?: number; guessed?: boolean }) {
  return (
    <View style={styles.stamp}>
      {dot && <View style={[styles.dot, end != null && { backgroundColor: color.text }]} />}
      <Text style={styles.time}>
        {time(at)}{end != null && `–${day.format(at) === day.format(end) ? '' : day.format(end) + ' '}${time(end)}`}{guessed && ' ?'}
      </Text>
    </View>
  );
}

function Slot({ slot, videos, active, inline }: { inline: boolean; slot: ScheduleSlot; videos: QueuedClip[]; active: boolean }) {
  return (
    <Card style={[styles.slot, inline ? styles.inline : active && { borderColor: color.accent }]}>
      <View style={s.row}>
        <Stamp dot={!inline} at={slot.startsAt} end={slot.endsAt === slot.startsAt ? undefined : slot.endsAt} guessed={slot.endGuessed} />
        <Text style={styles.stage}>{slot.stage}</Text>
      </View>
      <Text style={[s.title, inline && active && { color: color.accent }]}>{slot.artist}</Text>
      {videos.length > 0 && (
        <>
          <Text style={s.dim}>{videos.length === 1 ? '1 video' : `${videos.length} videos`}</Text>
          <FlatList
            horizontal
            data={videos}
            initialNumToRender={3}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: space.gap }}
            renderItem={({ item }) => <Clip clip={item} event={slot} thumbnail />}
          />
        </>
      )}
    </Card>
  );
}

function Clip({ clip, event, thumbnail }: { clip: QueuedClip; event?: ScheduleSlot; thumbnail?: boolean }) {
  const { fileUri, durationMs } = clip;
  const label = event?.artist ?? clip.label;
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
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Play video ${label} at ${time(clip.recordedAt)}, ${seconds} seconds`}
      onPress={() => router.push({ pathname: '/clip/[id]', params: { id: clip.id } })}
      style={({ pressed }) => [styles.clip, thumbnail && styles.thumbnail, pressed && { opacity: 0.8 }]}
    >
      {frame && <Image source={frame} style={StyleSheet.absoluteFill} />}
      <Stamp at={clip.recordedAt} />
      <View style={s.row}>
        {!thumbnail && !!label && <Text style={[styles.caption, styles.title]} numberOfLines={1}>{label}</Text>}
        <Text style={[styles.caption, styles.duration]}>{clip.late && 'Late · '}0:{String(seconds).padStart(2, '0')}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  past: { opacity: 0.65 },
  gray: { backgroundColor: color.textDim },
  line: { marginLeft: 29, height: space.xl, width: 2, backgroundColor: color.accent },
  stamp: {
    flexDirection: 'row', alignItems: 'center', gap: space.sm, alignSelf: 'flex-start',
    backgroundColor: color.scrim, borderRadius: radius.pill, paddingVertical: space.xs, paddingHorizontal: space.sm,
  },
  time: { fontSize: font.small, fontWeight: '600', fontVariant: ['tabular-nums'], color: color.text },
  slot: { gap: space.gap },
  stage: { flex: 1, textAlign: 'right', fontSize: font.small, color: color.textDim },
  dot: { width: 12, height: 12, borderRadius: radius.pill, backgroundColor: color.accent },
  title: { color: color.text, fontSize: font.body, fontWeight: '700' },
  clip: {
    aspectRatio: 1.8, backgroundColor: color.surfaceHigh, borderRadius: radius.md, overflow: 'hidden',
    justifyContent: 'space-between', padding: space.gap,
  },
  date: { paddingBottom: space.gap, fontWeight: '600' },
  surface: { backgroundColor: color.surface },
  start: { borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md },
  end: { borderBottomLeftRadius: radius.md, borderBottomRightRadius: radius.md, paddingBottom: space.md },
  inline: { padding: 0, borderWidth: 0 },
  entry: { marginLeft: space.xl, marginRight: space.md, marginTop: space.md },
  rail: { position: 'absolute', top: 0, bottom: 0, left: space.md - 1, width: 2, backgroundColor: color.accent },
  node: { position: 'absolute', left: -space.md - 6, top: 6 },
  thumbnail: { width: 144, aspectRatio: 1.3, padding: space.sm, borderRadius: radius.sm },
  caption: {
    backgroundColor: color.scrim, borderRadius: radius.sm, overflow: 'hidden',
    paddingHorizontal: space.sm, paddingVertical: space.xs, flexShrink: 1,
  },
  duration: { marginLeft: 'auto', color: color.text, fontSize: font.caption, fontWeight: '600', flexShrink: 0 },
});
