import type { ScheduleImportRequest, ScheduleImportResponse, ScheduleResponse, ScheduleImportSlot as Slot } from '@pulse/shared';
import { ProgramScan } from './ProgramScan';
import { CameraView } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { request, type Settings } from './lib/api';
import { readProgram, savedSlot, validSlot } from './lib/program';
import { Badge, Field, PrimaryButton, SecondaryButton } from './Controls';
import { colors, gap, styles as s } from './lib/theme';

async function photograph(camera: CameraView) {
  const { uri, width, height } = await camera.takePictureAsync();
  const context = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > 2048) context.resize(width > height ? { width: 2048 } : { height: 2048 });
  const image = await context.renderAsync();
  const jpeg = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.9, base64: true });
  return jpeg.base64!;
}

export function Schedule({ settings }: { settings: Settings }) {
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [photo, setPhoto] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const [slots, setSlots] = useState<Slot[]>([]);
  const [editing, edit] = useState<number>();
  const [result, report] = useState<ScheduleImportResponse>();

  const capturing = useRef(false);

  useEffect(() => {
    let active = true;
    request<ScheduleResponse>(settings, `/schedule?night=${settings.night}`).then(rows => {
      if (!active || capturing.current || !rows.length) return;
      setSlots(rows.map(savedSlot));
      report({ stored: rows.length, rejected: [] });
    }).catch(() => {
      if (active && !capturing.current) fail('Could not load the saved schedule.');
    });
    return () => { active = false; };
  }, [settings]);

  function retake() {
    fail('');
    setReady(false);
    setPhoto('');
    setSlots([]);
    report(undefined);
  }

  async function scan() {
    capturing.current = true;
    setBusy(true);
    fail('');
    let image = photo;
    try {
      image ||= await photograph(camera.current!);
      setPhoto(image);
      setSlots(await readProgram(settings.token, image));
      setPhoto('');
    } catch {
      fail(image ? 'Could not read the program. Check your token or retake the photo.' : 'Capture failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    setBusy(true);
    fail('');
    try {
      report(await request<ScheduleImportResponse>(settings, '/schedule/import', {
        night: settings.night, slots,
      } satisfies ScheduleImportRequest));
    } catch {
      fail('Send failed. Check the Mac connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  if (!settings.token && !slots.length) return <Text style={s.body}>Add a scoped DeepInfra token in Settings.</Text>;
  if (busy && photo) return <ProgramScan photo={photo} />;
  if (busy && slots.length) return <Text style={s.body}>Sending to Mac…</Text>;
  if (editing !== undefined) return <Editor night={settings.night} slot={slots[editing]} cancel={() => edit(undefined)} save={slot => {
    setSlots(slots.map((old, i) => i === editing ? slot : old));
    edit(undefined);
    report(undefined);
  }} />;

  if (!slots.length && !photo) return <View style={s.camera}>
    <CameraView ref={camera} style={StyleSheet.absoluteFill} mode="picture" facing="back"
      onCameraReady={() => setReady(true)} onMountError={() => fail('Camera unavailable. Reopen Schedule.')} />
    <View style={[s.bar, { alignSelf: 'center' }]}>
      <Text style={error ? s.error : s.body}>{error || 'Fit the program in the frame.'}</Text>
    </View>
    <View pointerEvents="none" style={s.guide} />
    <PrimaryButton floating title={busy ? 'Capturing…' : 'Capture'} disabled={!ready || busy} onPress={scan} />
  </View>;

  const stages = new Map<string, number[]>();
  slots.forEach(({ stage }, index) => {
    const indices = stages.get(stage);
    if (indices) indices.push(index);
    else stages.set(stage, [index]);
  });
  return <View style={s.panel}>
    {!!error && <Text style={s.error}>{error}</Text>}
    {result && <Text style={s.subtitle}>{result.stored} stored{result.rejected.length ? ` · ${result.rejected.length} rejected` : ' on server'}</Text>}
    <ScrollView contentContainerStyle={[s.list, { paddingBottom: 96 }]}>
      {!!slots.length && <Text style={s.label}>Tap an event to edit it. “?” marks an estimated end time.</Text>}
      {[...stages].map(([stage, indices]) => <View key={stage}>
        <Text style={[s.subtitle, { marginBottom: gap }]}>{stage}</Text>
        {indices.map((index, position) => {
          const slot = slots[index];
          const rejection = result?.rejected.find(row => row.index === index);
          const overnight = slot.endDay !== slot.startDay;
          return <View key={index}>
            {position > 0 && <View style={styles.line} />}
            <Pressable accessibilityRole="button" onPress={() => edit(index)}
              style={({ pressed }) => [s.card, pressed && { borderColor: colors.pink }]}>
              <View style={styles.meta}>
                <View style={[s.row, s.bar, styles.stamp]}>
                  <View style={[styles.dot, { backgroundColor: slot.endsAt ? colors.text : colors.pink }]} />
                  <Text style={[s.caption, s.numbers, { color: colors.text }]}>
                    {slot.startsAt}{!!slot.endsAt && `–${slot.endsAt}`}
                  </Text>
                </View>
                {slot.endGuessed && <Badge text="?" color={colors.gold} />}
                <Text style={s.label}>
                  {dateLabel(settings.night, slot.startDay)}
                  {!!slot.endsAt && overnight && ` – ${dateLabel(settings.night, slot.endDay)}`}
                </Text>
              </View>
              <Text style={s.title}>{slot.artist}</Text>
              {rejection && <Text style={s.error}>{rejection.reason}</Text>}
            </Pressable>
          </View>;
        })}
      </View>)}
    </ScrollView>
    <View pointerEvents="box-none" style={[s.row, styles.actions]}>
      <Pressable accessibilityRole="button" onPress={retake} style={[s.action, styles.retake]}>
        <Text style={s.buttonText}>Retake</Text>
      </Pressable>
      {photo ? <PrimaryButton floating title="Try again" onPress={scan} /> :
        <PrimaryButton floating title={!result ? 'Send to Mac' : result.rejected.length ? 'Retry send' : 'Sent'} disabled={result?.rejected.length === 0} onPress={send} />}
    </View>
  </View>;
}

function dateLabel(night: string, day = 0) {
  const date = new Date(night);
  date.setUTCDate(date.getUTCDate() + day);
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

function Editor({ night, slot, save, cancel }: { night: string; slot: Slot; save: (slot: Slot) => void; cancel: () => void }) {
  const [draft, set] = useState(slot);
  const labels = { stage: 'Stage', artist: 'Event or artist', startsAt: 'Start (HH:MM)', endsAt: 'End (HH:MM, optional)' };
  return <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={s.list}>
    {(Object.keys(labels) as (keyof typeof labels)[]).map(field =>
      <Field key={field} label={labels[field]} value={draft[field]} autoCorrect={false}
        onChangeText={value => set({ ...draft, [field]: value })} />)}
    {(['startDay', 'endDay'] as const).map(key => (key === 'startDay' || !!draft.endsAt) &&
      <View key={key} style={s.row}>
        <SecondaryButton title="−" disabled={!draft[key]} onPress={() => set({ ...draft, [key]: draft[key]! - 1 })} />
        <Text style={s.body}>{key === 'startDay' ? 'Start' : 'End'} · {dateLabel(night, draft[key])}</Text>
        <SecondaryButton title="+" disabled={draft[key] === 6} onPress={() => set({ ...draft, [key]: (draft[key] ?? 0) + 1 })} />
      </View>)}
    <PrimaryButton title="Save" disabled={!validSlot(draft)}
      onPress={() => save({ ...draft, endGuessed: slot.endGuessed && draft.endsAt === slot.endsAt && draft.endDay === slot.endDay })} />
    <SecondaryButton title="Cancel" onPress={cancel} />
  </ScrollView>;
}

const styles = StyleSheet.create({
  actions: { position: 'absolute', bottom: gap, left: 0, right: 0 },
  retake: { backgroundColor: colors.scrim, borderColor: colors.text, borderWidth: 1 },
  line: { marginLeft: 25, height: 24, width: 3, backgroundColor: colors.pink },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  stamp: { paddingHorizontal: 8, paddingVertical: 4 },
  dot: { width: 12, height: 12, borderRadius: 6 },
});
