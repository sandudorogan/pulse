import { useEffect, useState, type ReactNode } from 'react';
import { AppState, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import type { ScheduleSlot } from '@pulse/shared';
import { api } from './session';
import { useStore } from './state';
import { readJsonArray, writeJson } from './storage';
import { theme } from './theme';
import { Card, s } from './ui';
import { retryNow, useClips, type QueuedClip } from './uploads';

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
      contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg }}
      ListHeaderComponent={
        <View style={{ gap: space.gap, marginBottom: space.gap }}>
          {children}
          <Text style={s.title}>Tonight</Text>
          {!slots.length && <Text style={s.dim}>The timetable shows up here once the organisers publish it.</Text>}
        </View>
      }
      renderItem={({ item }) => (
        <View style={styles.row}>
          <Text style={[s.dim, styles.time]}>{time(item.at)}</Text>
          <View style={styles.track}>
            <View style={styles.line} />
            <View style={[s.dot, { backgroundColor: 'slot' in item ? color.textDim : color.accent }]} />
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

const badges = {
  done: ['Uploaded', color.ok],
  waiting: ['Waiting', color.gold],
  uploading: ['Uploading', color.gold],
  failed: ['Failed', color.danger],
  rejected: ['Not accepted', color.danger],
};

function Clip({ clip }: { clip: QueuedClip }) {
  const [label, backgroundColor] = badges[clip.state];
  return (
    <View style={{ gap: space.xs }}>
      <Text style={styles.title}>Your clip · {clip.label || 'Pulse'}</Text>
      <View style={s.row}>
        <Text style={s.dim}>{(clip.durationMs / 1000).toFixed(1)} s{clip.late && ' · late'}</Text>
        <Text style={[styles.overline, styles.badge, { backgroundColor }]}>{label}</Text>
      </View>
      {(clip.state === 'failed' || clip.state === 'rejected') && (
        <Pressable accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }} onPress={() => retryNow(clip.id)}>
          <Text style={[s.dim, { color: color.accent }]}>Retry now · {clip.error}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.gap, paddingBottom: space.gap },
  time: { width: 44, fontVariant: ['tabular-nums'] },
  track: { alignItems: 'center', paddingTop: 6 },
  line: { position: 'absolute', top: 0, bottom: -space.gap, width: 1, backgroundColor: color.border },
  title: { color: color.text, fontSize: font.body, fontWeight: '700' },
  overline: { color: color.textDim, fontSize: font.caption, fontWeight: '700', textTransform: 'uppercase' },
  badge: { color: color.accentText, borderRadius: radius.pill, overflow: 'hidden', paddingHorizontal: space.sm, paddingVertical: space.xs },
});
