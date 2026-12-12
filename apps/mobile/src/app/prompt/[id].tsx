// Prompt screen: countdown, ready, recording, done, saved, expired (tech spec 6).
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { File } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import Svg, { Circle } from 'react-native-svg';
import {
  LATE_AFTER_SECONDS, RECORD_MAX_SECONDS, RECORD_MIN_SECONDS, VIDEO, type PromptMessage,
} from '@pulse/shared';
import { randomId, serverNow } from '@pulse/app-kit';
import { getState, markFilmed, useStore } from '../../state';
import { ack, api, setOpenPrompt } from '../../session';
import { endSystemCountdown } from '../../countdown';
import { addClip } from '../../uploads';
import { Button, s } from '../../ui';
import { theme } from '../../theme';

type Phase = 'loading' | 'countdown' | 'ready' | 'recording' | 'done' | 'saved' | 'expired' | 'filmed';

const RING = 48; // 84 pt ring plus room for the 6 pt arc
const STROKE = 6;
const CIRC = 2 * Math.PI * (RING - STROKE / 2);

export default function PromptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const offset = useStore((st) => st.clockOffsetMs);
  const stored = useStore((st) => (st.lastPrompt?.promptId === id ? st.lastPrompt : null));
  const alreadyFilmed = useStore((st) => st.filmed.includes(id));
  const [prompt, setPrompt] = useState<PromptMessage | null>(stored);
  const [now, setNow] = useState(() => serverNow(offset));
  const [cameraReady, setCameraReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recStart, setRecStart] = useState(0);
  const [result, setResult] = useState<'done' | 'saved' | null>(null);
  const [camPerm, requestCam] = useCameraPermissions();
  const [micPerm, requestMic] = useMicrophonePermissions();
  const camRef = useRef<CameraView>(null);
  const zeroBuzzed = useRef(false);
  const [toast, setToast] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(!!stored);

  // Mark this screen open, ack "opened", and load the prompt if we came from a link.
  useEffect(() => {
    setOpenPrompt(id);
    void ack(id, 'opened');
    if (!stored) {
      api.activePrompt(getState().deviceId)
        .then((r) => { if (r.prompt?.promptId === id) setPrompt(r.prompt); else setPrompt(null); })
        .catch(() => setPrompt(null))
        .finally(() => setLoaded(true));
    }
    return () => setOpenPrompt(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => { if (stored) setPrompt(stored); }, [stored]);

  useEffect(() => {
    if (camPerm && !camPerm.granted && camPerm.canAskAgain) void requestCam();
    if (micPerm && !micPerm.granted && micPerm.canAskAgain) void requestMic();
  }, [camPerm, micPerm, requestCam, requestMic]);

  // Clock tick: fast while recording for the ring, otherwise 10 per second.
  useEffect(() => {
    const t = setInterval(() => setNow(serverNow(getState().clockOffsetMs)), recording ? 33 : 100);
    return () => clearInterval(t);
  }, [recording]);

  const phase: Phase = !prompt
    ? (loaded ? 'expired' : 'loading')
    : result ?? (recording ? 'recording'
      : alreadyFilmed ? 'filmed'
      : now < prompt.showAt ? 'countdown'
      : now < prompt.expiresAt ? 'ready' : 'expired');

  // Second haptic at zero.
  useEffect(() => {
    if (phase === 'ready' && !zeroBuzzed.current) {
      zeroBuzzed.current = true;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    if (phase === 'expired' && prompt) endSystemCountdown(prompt.promptId);
  }, [phase, prompt]);

  async function startRecording() {
    if (!prompt || phase !== 'ready' || !cameraReady || !camRef.current) return;
    const startedLocal = Date.now();
    const recordedAt = serverNow(getState().clockOffsetMs);
    setRecStart(startedLocal);
    setRecording(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      const res = await camRef.current.recordAsync({
        maxDuration: RECORD_MAX_SECONDS,
        // iPhone: the bitrate only applies with an explicit codec.
        ...(Platform.OS === 'ios' ? { codec: VIDEO.codec } : {}),
      });
      const durationMs = Math.min(Date.now() - startedLocal, RECORD_MAX_SECONDS * 1000);
      setRecording(false);
      if (!res?.uri) return;
      if (durationMs < RECORD_MIN_SECONDS * 1000) {
        try { new File(res.uri).delete(); } catch { /* cache file */ }
        setToast('Hold a bit longer');
        setTimeout(() => setToast(null), 1500);
        return;
      }
      setResult('done');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      addClip({
        id: randomId(),
        promptId: prompt.promptId,
        label: prompt.label,
        tempUri: res.uri,
        recordedAt,
        durationMs,
        late: recordedAt - prompt.showAt > LATE_AFTER_SECONDS * 1000,
      });
      markFilmed(prompt.promptId);
      endSystemCountdown(prompt.promptId);
      setTimeout(() => setResult('saved'), 900);
    } catch (e) {
      console.warn('recordAsync failed', e);
      setRecording(false);
    }
  }

  function stopRecording() {
    if (recording) camRef.current?.stopRecording();
  }

  const showCamera = !!camPerm?.granted && (phase === 'countdown' || phase === 'ready' || phase === 'recording' || phase === 'done');
  const secs = prompt ? Math.max(0, Math.ceil((prompt.showAt - now) / 1000)) : 0;
  const elapsed = recording ? Math.min(RECORD_MAX_SECONDS * 1000, Date.now() - recStart) : 0;

  const holdable = phase === 'ready' || phase === 'recording';
  return (
    // Holding anywhere on the screen records (design spec 7.3).
    <Pressable style={s.screen} onPressIn={startRecording} onPressOut={stopRecording} disabled={!holdable || !cameraReady}>
      {showCamera && (
        <CameraView
          ref={camRef}
          style={StyleSheet.absoluteFill}
          facing="back"
          mode="video"
          videoQuality={VIDEO.quality}
          videoBitrate={VIDEO.bitrate}
          onCameraReady={() => setCameraReady(true)}
        />
      )}
      {phase === 'countdown' && <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.6)' }]} />}

      <SafeAreaView style={{ flex: 1 }}>
        <View style={[s.row, { justifyContent: 'space-between', padding: theme.space.md }]}>
          {phase === 'recording' ? (
            <View style={[s.row, st.recPill]}>
              <View style={st.recDot} />
              <Text style={st.recText}>REC {(elapsed / 1000).toFixed(1)}s</Text>
            </View>
          ) : (
            <Text style={[s.body, { fontWeight: '800' }]}>{prompt?.label ?? 'Festival Pulse'}</Text>
          )}
          {phase !== 'recording' && (
            <Pressable onPress={() => router.back()} hitSlop={16}>
              <Text style={[s.title, { color: theme.color.textDim }]}>✕</Text>
            </Pressable>
          )}
        </View>

        <View style={st.center}>
          {phase === 'loading' && <Text style={s.dim}>Loading…</Text>}
          {phase === 'countdown' && (
            <>
              <Text style={[st.countdown, secs <= 1 && { color: theme.color.accent }]}>{secs}</Text>
              <Text style={[s.body, { fontWeight: '700' }]}>Point at the stage.</Text>
            </>
          )}
          {phase === 'expired' && (
            <>
              <Text style={s.title}>This moment has passed</Text>
              <Text style={s.dim}>Stay close. Another is coming.</Text>
              <Button title="Back to home" kind="ghost" onPress={() => router.replace('/')} style={{ marginTop: theme.space.lg }} />
            </>
          )}
          {phase === 'filmed' && (
            <>
              <Text style={s.title}>You already filmed this one ✓</Text>
              <Button title="My clips" kind="ghost" onPress={() => router.replace('/clips')} style={{ marginTop: theme.space.lg }} />
            </>
          )}
          {phase === 'saved' && (
            <>
              <Text style={[s.hero, { color: theme.color.accent }]}>✓</Text>
              <Text style={s.title}>You're in the raffle</Text>
              <Text style={s.dim}>Your clip is uploading.</Text>
              <Button title="My clips →" onPress={() => router.replace('/clips')} style={{ marginTop: theme.space.lg, alignSelf: 'stretch' }} />
              <Button title="Back to home" kind="ghost" onPress={() => router.replace('/')} style={{ marginTop: theme.space.sm, alignSelf: 'stretch' }} />
            </>
          )}
        </View>

        {(phase === 'ready' || phase === 'recording' || phase === 'done') && (
          <View style={st.bottom}>
            {toast && <Text style={[st.recPill, st.recText, { marginBottom: theme.space.md }]}>{toast}</Text>}
            {phase === 'ready' && <Text style={[s.body, { fontWeight: '800', marginBottom: theme.space.md }]}>Hold to film · 10 s max</Text>}
            <HoldTarget
              phase={phase}
              progress={elapsed / (RECORD_MAX_SECONDS * 1000)}
            />
          </View>
        )}
      </SafeAreaView>
    </Pressable>
  );
}

function HoldTarget({ phase, progress }: { phase: Phase; progress: number }) {
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (phase !== 'ready') { pulse.setValue(1); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1.08, duration: 800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [phase, pulse]);

  const done = phase === 'done';
  const ringProgress = done ? 1 : progress;
  return (
    <View pointerEvents="none">
      <Animated.View style={{ width: RING * 2, height: RING * 2, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pulse }] }}>
        <Svg width={RING * 2} height={RING * 2} style={StyleSheet.absoluteFill}>
          <Circle cx={RING} cy={RING} r={RING - STROKE / 2} stroke="#FFFFFF" strokeWidth={STROKE} fill="none" />
          <Circle
            cx={RING} cy={RING} r={RING - STROKE / 2}
            stroke={theme.color.accent}
            strokeWidth={STROKE} fill="none"
            strokeDasharray={`${CIRC} ${CIRC}`}
            strokeDashoffset={CIRC * (1 - ringProgress)}
            strokeLinecap="round"
            transform={`rotate(-90 ${RING} ${RING})`}
          />
        </Svg>
        <View style={[st.inner, phase === 'recording' && st.innerRec, done && st.innerDone]}>
          {done && <Text style={{ fontSize: 30, color: theme.color.accentText, fontWeight: '900' }}>✓</Text>}
        </View>
      </Animated.View>
    </View>
  );
}

const st = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: theme.space.lg, gap: theme.space.sm },
  countdown: { color: theme.color.text, fontSize: theme.font.countdown, fontWeight: '900', fontVariant: ['tabular-nums'] },
  bottom: { alignItems: 'center', paddingBottom: theme.space.xl },
  inner: { width: 64, height: 64, borderRadius: 32, backgroundColor: theme.color.accent, alignItems: 'center', justifyContent: 'center' },
  innerRec: { width: 34, height: 34, borderRadius: 8, backgroundColor: theme.color.accent },
  innerDone: { width: 64, height: 64, borderRadius: 32, backgroundColor: theme.color.accent },
  recPill: { backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: theme.color.rec },
  recText: { color: theme.color.text, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
