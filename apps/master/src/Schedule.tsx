import type { ScheduleImportRequest, ScheduleImportResponse, ScheduleImportSlot as Slot } from '@pulse/shared';
import { CameraView } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { request, type Settings } from './lib/api';
import { readProgram, validSlot } from './lib/program';
import { Badge, Field, PrimaryButton, SecondaryButton } from './Controls';
import { colors, styles as s } from './lib/theme';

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

  function retake() {
    fail('');
    setReady(false);
    setPhoto('');
    setSlots([]);
    report(undefined);
  }

  async function scan() {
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

  if (!settings.token) return <Text style={s.body}>Add a scoped DeepInfra token in Settings.</Text>;
  if (busy && (photo || slots.length)) return <Text style={s.body}>{slots.length ? 'Sending to Mac…' : 'Reading program…'}</Text>;
  if (editing !== undefined) return <Editor slot={slots[editing]} cancel={() => edit(undefined)} save={slot => {
    setSlots(slots.map((old, i) => i === editing ? slot : old));
    edit(undefined);
    report(undefined);
  }} />;

  if (!slots.length && !photo) return <View style={s.panel}>
    <Text style={[s.body, { color: colors.muted }]}>Fit the program in the frame.</Text>
    <View style={s.panel}>
      <CameraView ref={camera} style={s.panel} mode="picture" facing="back"
        onCameraReady={() => setReady(true)} onMountError={() => fail('Camera unavailable. Reopen Schedule.')} />
      <View pointerEvents="none" style={s.guide} />
    </View>
    {!!error && <Text style={s.error}>{error}</Text>}
    <PrimaryButton title={busy ? 'Capturing…' : 'Capture'} disabled={!ready || busy} onPress={scan} />
  </View>;

  const stages = new Set(slots.map(slot => slot.stage));
  return <View style={s.panel}>
    {!!error && <Text style={s.error}>{error}</Text>}
    {result && <Text style={s.title}>{result.stored} stored · {result.rejected.length} rejected</Text>}
    <ScrollView contentContainerStyle={s.list}>
      {result?.rejected.map(({ index, reason }) =>
        <Text key={index} style={s.error}>{slots[index]?.artist} · {reason.replace(/!/g, '')} · Tap the row to edit.</Text>)}
      {!!slots.length && <Text style={s.caption}>{settings.night} · Tap to edit · ? estimated end</Text>}
      {[...stages].map(stage => <View key={stage} style={s.list}>
        <Text style={s.subtitle}>{stage}</Text>
        {slots.map((slot, index) => slot.stage === stage &&
          <Pressable key={index} accessibilityRole="button" style={[s.row, s.card]} onPress={() => edit(index)}>
            <Text style={[s.body, s.numbers]}>{slot.startsAt} – {slot.endsAt}</Text>
            {slot.endGuessed && <Badge text="?" color={colors.gold} />}
            <Text style={[s.body, { flex: 1 }]}>{slot.artist}</Text>
          </Pressable>)}
      </View>)}
    </ScrollView>
    <View style={s.row}>
      <View style={s.panel}><SecondaryButton title="Retake" onPress={retake} /></View>
      <View style={s.panel}>{photo ? <PrimaryButton title="Try again" onPress={scan} /> :
        <PrimaryButton title="Send to Mac" disabled={!!result} onPress={send} />}</View>
    </View>
  </View>;
}

function Editor({ slot, save, cancel }: { slot: Slot; save: (slot: Slot) => void; cancel: () => void }) {
  const [draft, set] = useState(slot);
  const labels = { stage: 'Stage', artist: 'Artist', startsAt: 'Start (HH:MM)', endsAt: 'End (HH:MM)' };
  return <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={s.list}>
    {(Object.keys(labels) as (keyof typeof labels)[]).map(field =>
      <Field key={field} label={labels[field]} value={draft[field]} autoCorrect={false}
        onChangeText={value => set({ ...draft, [field]: value })} />)}
    <PrimaryButton title="Save" disabled={!validSlot(draft)}
      onPress={() => save({ ...draft, endGuessed: slot.endGuessed && draft.endsAt === slot.endsAt })} />
    <SecondaryButton title="Cancel" onPress={cancel} />
  </ScrollView>;
}
