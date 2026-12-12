import { useEffect, useState, type ReactNode } from 'react';
import { AppState, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { createVideoPlayer, type VideoThumbnail } from 'expo-video';
import { router, useIsFocused } from 'expo-router';
import type { ScheduleSlot } from '@pulse/shared';
import { scheduleEvents } from './session';
import { useStore } from './state';
import { readJsonArray, writeJson } from './storage';
import { theme } from './theme';
import { Card, s } from './ui';
import { useClips, type QueuedClip } from './uploads';
import { useFeed, type FeedClip } from './feed';
import { api } from './session';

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
  const { top, bottom } = useSafeAreaInsets();
  const slots = useSchedule();
  const clips = useClips();
  const feed = useFeed();
  function eventFor(clip: { recordedAt: number; label?: string }) {
    const active = slots.filter(s => s.startsAt <= clip.recordedAt && clip.recordedAt < s.endsAt);
    return active.length === 1 ? active[0] : active.find(s => s.stage === clip.label);
  }
  // The upload queue wins for this phone's own clips: it has the local file and the upload state.
  const own = new Set(clips.map((c) => c.id));
  const rows = [
    ...slots.map((slot) => ({ key: 'slot-' + slot.id, at: slot.startsAt, slot })),
    ...clips.map((clip) => ({ key: 'clip-' + clip.id, at: clip.recordedAt, clip })),
    ...feed.filter((c) => !own.has(c.id)).map((other) => ({ key: 'feed-' + other.id, at: other.recordedAt, other })),
    { key: 'now', at: now },
  ].sort((a, b) => a.at - b.at);

  return (
    <FlatList
      data={rows}
      contentContainerStyle={{ paddingHorizontal: space.lg, paddingTop: top + 72, paddingBottom: bottom + 96 }}
      ListHeaderComponent={
        <View style={{ gap: space.gap, marginBottom: space.gap }}>
          {children}
          <Text style={s.title}>Timeline</Text>
          {!slots.length && !clips.length && !feed.length && <Text style={s.dim}>The timetable shows up here once the organisers publish it.</Text>}
        </View>
      }
      renderItem={({ item, index }) => (
        <View>
          {(index === 0 || day.format(item.at) !== day.format(rows[index - 1].at)) &&
            <Text style={[s.dim, { marginBottom: space.sm }]}>{day.format(item.at)}</Text>}
          {'slot' in item ? <Slot slot={item.slot} active={item.at <= now && now < item.slot.endsAt} />
            : 'clip' in item ? <Clip clip={item.clip} event={eventFor(item.clip)} />
            : 'other' in item ? <OtherClip clip={item.other} event={eventFor(item.other)} />
            : <View style={[s.row, { paddingLeft: space.gap }]}>
                <Stamp at={now} />
                <Text style={[styles.title, { color: color.accent }]}>Now</Text>
                <View style={{ flex: 1, height: 1, backgroundColor: color.accent }} />
              </View>}
          {index < rows.length - 1 && <View style={styles.line} />}
        </View>
      )}
    />
  );
}

function Stamp({ at, end, guessed }: { at: number; end?: number; guessed?: boolean }) {
  return (
    <View style={styles.stamp}>
      <View style={[styles.dot, end != null && { backgroundColor: color.text }]} />
      <Text style={styles.time}>
        {time(at)}{end != null && `–${day.format(at) === day.format(end) ? '' : day.format(end) + ' '}${time(end)}`}{guessed && ' ?'}
      </Text>
    </View>
  );
}

function Slot({ slot, active }: { slot: ScheduleSlot; active: boolean }) {
  return (
    <Card style={[styles.slot, active && { borderColor: color.accent }]}>
      <View style={s.row}>
        <Stamp at={slot.startsAt} end={slot.endsAt === slot.startsAt ? undefined : slot.endsAt} guessed={slot.endGuessed} />
        <Text style={styles.stage}>{slot.stage}</Text>
      </View>
      <Text style={s.title}>{slot.artist}</Text>
    </Card>
  );
}

function Clip({ clip, event }: { clip: QueuedClip; event?: ScheduleSlot }) {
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
  const title = event?.artist ?? label;
  return (
    <ClipCard id={clip.id} at={clip.recordedAt} seconds={seconds} late={clip.late} title={title} author='You' frame={frame} />
  );
}

/** A clip another phone filmed, from the server. */
function OtherClip({ clip, event }: { clip: FeedClip; event?: ScheduleSlot }) {
  const frame = clip.thumbUrl ? { uri: clip.thumbUrl, headers: api.headers() } : undefined;
  return (
    <ClipCard id={clip.id} at={clip.recordedAt} seconds={Math.round(clip.durationMs / 1000)} late={clip.late}
      title={event?.artist} author={clip.author} frame={frame} />
  );
}

function ClipCard({ id, at, seconds, late, title, author, frame }: {
  id: string; at: number; seconds: number; late: boolean; title?: string; author: string;
  frame?: VideoThumbnail | { uri: string; headers: Record<string, string> };
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Play video${title ? ` ${title}` : ''} by ${author}, ${seconds} seconds`}
      onPress={() => router.push({ pathname: '/clip/[id]', params: { id } })}
      style={({ pressed }) => [styles.clip, pressed && { opacity: 0.8 }]}
    >
      {frame && <Image source={frame} style={StyleSheet.absoluteFill} />}
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Stamp at={at} />
        <Text style={[styles.caption, styles.author]} numberOfLines={1}>{author}</Text>
      </View>
      <View style={s.row}>
        {!!title && <Text style={[styles.caption, styles.title]} numberOfLines={1}>{title}</Text>}
        <Text style={[styles.caption, styles.duration]}>{late && 'Late · '}0:{String(seconds).padStart(2, '0')}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  line: { marginLeft: 25, height: 24, width: 3, backgroundColor: color.accent },
  stamp: {
    flexDirection: 'row', alignItems: 'center', gap: space.sm, alignSelf: 'flex-start',
    backgroundColor: color.scrim, borderRadius: radius.pill, paddingVertical: space.xs, paddingHorizontal: space.sm,
  },
  time: { fontSize: font.caption, fontVariant: ['tabular-nums'], color: color.text, opacity: 0.8 },
  slot: { padding: space.gap, gap: space.sm },
  stage: { flex: 1, textAlign: 'right', fontSize: font.small, color: color.textDim },
  dot: { width: 12, height: 12, borderRadius: radius.pill, backgroundColor: color.accent },
  title: { color: color.text, fontSize: font.body, fontWeight: '700' },
  clip: {
    aspectRatio: 1.8, backgroundColor: color.surfaceHigh, borderRadius: radius.md, overflow: 'hidden',
    justifyContent: 'space-between', padding: space.gap,
  },
  caption: {
    backgroundColor: color.scrim, borderRadius: radius.sm, overflow: 'hidden',
    paddingHorizontal: space.sm, paddingVertical: space.xs, flexShrink: 1,
  },
  author: { color: color.text, fontSize: font.caption, fontWeight: '700', maxWidth: '50%' },
  duration: { marginLeft: 'auto', color: color.text, fontSize: font.caption, fontWeight: '600', flexShrink: 0 },
});
