import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import { requireNativeModule } from 'expo';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, type CameraType, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { Image } from 'expo-image';
import { File } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import Svg, { Circle, Path } from 'react-native-svg';
import {
  LATE_AFTER_SECONDS, RECORD_MAX_SECONDS, RECORD_MIN_SECONDS, VIDEO, type PromptMessage,
} from '@pulse/shared';
import { randomId, serverNow } from '@pulse/app-kit';
import { getState, markFilmed, useStore } from '../../state';
import { ack, api, RECORD_NOW, setOpenPrompt } from '../../session';
import { endSystemCountdown } from '../../countdown';
import { addClip, useClips } from '../../uploads';
import { useThumbnail } from '../../thumbnail';
import { Icon } from '../../icons';
import { Button, RoundButton, UploadBadges, s } from '../../ui';
import { theme } from '../../theme';

/** The visible countdown always runs 10 to 0; before that the screen says "Get ready". Same value as COUNTDOWN_SECONDS in the Android module. */
const COUNTDOWN_SECONDS = 10;

type Phase = 'loading' | 'countdown' | 'ready' | 'recording' | 'done' | 'expired';

const persistentVideo = Platform.OS === 'ios' &&
  requireNativeModule<{ persistentVideoAvailable?: boolean }>('ExpoCamera').persistentVideoAvailable === true;
const canFlipWhileRecording = Platform.OS === 'android' || persistentVideo;

const { color, radius, space } = theme;
const RING = 48; // 84 pt ring plus room for the 6 pt arc
const STROKE = 6;
const CIRC = 2 * Math.PI * (RING - STROKE / 2);
/** Share of the screen height the finger travels, while holding, to go from no zoom to full zoom. */
const ZOOM_TRAVEL = 0.45;

export default function PromptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const free = id === RECORD_NOW;
  const offset = useStore((st) => st.clockOffsetMs);
  const stored = useStore((st) => (st.lastPrompt?.promptId === id ? st.lastPrompt : null));
  const [alreadyFilmed, setAlreadyFilmed] = useState(() => getState().filmed.includes(id));
  const [fetched, setFetched] = useState<PromptMessage | null>(null);
  const prompt = stored ?? fetched;
  const [localNow, setLocalNow] = useState(Date.now);
  const now = localNow + offset;
  const [cameraReady, setCameraReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recStart, setRecStart] = useState(0);
  const [clipId, setClipId] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(true);
  const [camPerm, requestCam] = useCameraPermissions();
  const [micPerm, requestMic] = useMicrophonePermissions();
  const camRef = useRef<CameraView>(null);
  const zeroBuzzed = useRef(false);
  const [toast, setToast] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(!!stored || free);
  const [facing, setFacing] = useState<CameraType>('back');
  const [zoom, setZoom] = useState(0);
  // While the finger holds the screen: sliding it up zooms in, sliding back down zooms out (as in Instagram).
  const holding = useRef(false);
  const drag = useRef({ id: '', y: 0, lastY: 0, zoom: 0 });
  // Where the switch-camera button is, so a second finger can tap it while the first one films.
  const flipBox = useRef<ComponentRef<typeof View>>(null);
  const flipRect = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const { height } = useWindowDimensions();

  // Mark this screen open, ack "opened", and load the prompt if we came from a link.
  useEffect(() => {
    if (alreadyFilmed) {
      router.replace('/');
      return;
    }
    setOpenPrompt(id);
    if (free) return () => setOpenPrompt(null);
    void ack(id, 'opened');
    if (!stored) {
      api.activePrompt(getState().deviceId)
        .then(({ prompt, filmed }) => {
          if (prompt?.promptId !== id) return;
          if (filmed) {
            markFilmed(id);
            setAlreadyFilmed(true);
          } else setFetched(prompt);
        })
        .catch(() => setFetched(null))
        .finally(() => setLoaded(true));
    }
    return () => setOpenPrompt(null);
  }, [id, free, alreadyFilmed, stored]);

  useEffect(() => {
    if (alreadyFilmed) return;
    if (camPerm && !camPerm.granted && camPerm.canAskAgain) void requestCam();
    if (micPerm && !micPerm.granted && micPerm.canAskAgain) void requestMic();
  }, [alreadyFilmed, camPerm, micPerm, requestCam, requestMic]);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => sub.remove();
  }, []);

  // Clock tick: fast while recording for the ring, otherwise 10 per second.
  useEffect(() => {
    if (clipId) return;
    const t = setInterval(() => setLocalNow(Date.now()), recording ? 33 : 100);
    return () => clearInterval(t);
  }, [recording, clipId]);

  useEffect(() => {
    if (!clipId) return;
    const timer = setTimeout(() => setSaved(true), 600);
    return () => clearTimeout(timer);
  }, [clipId]);

  const phase: Phase = clipId ? 'done'
    : alreadyFilmed ? 'loading'
    : recording ? 'recording'
    : free ? 'ready'
    : !prompt ? (loaded ? 'expired' : 'loading')
    : now < prompt.showAt ? 'countdown'
    : now < prompt.expiresAt ? 'ready' : 'expired';

  const secs = prompt ? Math.max(0, Math.ceil((prompt.showAt - now) / 1000)) : 0;

  // A firm tap on every second from 10 to 1.
  const lastTick = useRef<number | null>(null);
  useEffect(() => {
    if (phase !== 'countdown' || secs > COUNTDOWN_SECONDS || secs < 1 || lastTick.current === secs) return;
    lastTick.current = secs;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
  }, [phase, secs]);

  // Second haptic at zero.
  useEffect(() => {
    if (phase === 'ready' && !free && !zeroBuzzed.current) {
      zeroBuzzed.current = true;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    if (phase === 'expired' && prompt) endSystemCountdown(prompt.promptId);
  }, [phase, prompt, free]);

  async function startRecording() {
    if (!(prompt || free) || !holdable || recording || !cameraReady || !camRef.current) return;
    const startedLocal = Date.now();
    const recordedAt = serverNow(getState().clockOffsetMs);
    setLocalNow(startedLocal);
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
      const recordedId = randomId();
      addClip({
        id: recordedId,
        promptId: prompt?.promptId ?? '',
        label: prompt?.label ?? '',
        tempUri: res.uri,
        recordedAt,
        durationMs,
        late: !!prompt && recordedAt - prompt.showAt > LATE_AFTER_SECONDS * 1000,
      });
      setClipId(recordedId);
      if (prompt) {
        markFilmed(prompt.promptId);
        endSystemCountdown(prompt.promptId);
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e) {
      console.warn('recordAsync failed', e);
      setRecording(false);
    }
  }

  function stopRecording() {
    holding.current = false;
    if (recording) camRef.current?.stopRecording();
  }

  function onTouchStart(e: GestureResponderEvent) {
    const touch = e.nativeEvent.changedTouches?.[0] ?? e.nativeEvent;
    const { identifier, pageX, pageY } = touch;
    // Count fingers, not order: Android can report the press (which starts filming) before this event.
    if ((e.nativeEvent.touches?.length ?? 1) <= 1) {
      drag.current = { id: String(identifier), y: pageY, lastY: pageY, zoom };
      return;
    }
    if (!holding.current || !canFlipWhileRecording) return;
    // A second finger while filming: on the switch button, it flips the camera and filming carries on.
    const box = flipRect.current;
    const slop = 16;
    if (box && pageX >= box.x - slop && pageX <= box.x + box.w + slop && pageY >= box.y - slop && pageY <= box.y + box.h + slop) flip();
  }

  function onTouchMove(e: GestureResponderEvent) {
    if (!holding.current) return;
    // Only the finger that started filming zooms.
    const touches = e.nativeEvent.touches ?? [];
    // With one finger down it is the filming finger, whatever id Android gave it.
    const finger = touches.find((x) => String(x.identifier) === drag.current.id) ?? (touches.length <= 1 ? e.nativeEvent : undefined);
    if (!finger) return;
    drag.current.lastY = finger.pageY;
    const next = drag.current.zoom + (drag.current.y - finger.pageY) / (height * ZOOM_TRAVEL);
    const clamped = Math.round(Math.min(1, Math.max(0, next)) * 100) / 100;
    if (clamped !== zoom) setZoom(clamped);
  }

  function flip() {
    setZoom(0);
    // Zooming starts again from where the finger is now.
    drag.current = { ...drag.current, y: drag.current.lastY, zoom: 0 };
    setFacing((f) => (f === 'back' ? 'front' : 'back'));
    void Haptics.selectionAsync().catch(() => {});
  }

  const showCamera = !!camPerm?.granted && (phase === 'countdown' || phase === 'ready' || phase === 'recording' || phase === 'done');
  const holdable = phase === 'countdown' || phase === 'ready' || phase === 'recording';
  const elapsed = recording ? Math.min(RECORD_MAX_SECONDS * 1000, localNow - recStart) : 0;

  if (saved && clipId) return <Saved clipId={clipId} />;
  if (phase === 'expired') {
    return (
      <SafeAreaView style={[s.screen, st.center]}>
        <Icon name="clock" size={48} color={color.textDim} />
        <Text style={s.title}>This moment has passed</Text>
        <Text style={s.dim}>Stay close. Another is coming.</Text>
        <Button title="Back to home" kind="ghost" onPress={() => router.replace('/')} style={{ marginTop: space.md }} />
      </SafeAreaView>
    );
  }

  return (
    // Holding anywhere on the screen records (design spec 7.3).
    <Pressable
      style={s.screen}
      onPressIn={() => { holding.current = true; void startRecording(); }}
      onPressOut={stopRecording}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      disabled={!holdable || !cameraReady}
      // Nothing may take the touch over while filming, or the video would stop.
      cancelable={false}
    >
      {showCamera && (
        <CameraView
          ref={camRef}
          style={StyleSheet.absoluteFill}
          facing={facing}
          zoom={zoom}
          mode={persistentVideo ? 'persistentVideo' : 'video'}
          videoQuality={VIDEO.quality}
          videoBitrate={VIDEO.bitrate}
          onCameraReady={() => setCameraReady(true)}
        />
      )}
      {phase === 'countdown' && <View style={[StyleSheet.absoluteFill, st.scrim]} />}

      <SafeAreaView style={{ flex: 1 }}>
        <View style={st.top}>
          {!recording && !clipId && (
            <RoundButton icon="x" label="Close" style={{ position: 'absolute', left: space.md }}
              onPress={() => router.canGoBack() ? router.back() : router.replace('/')} />
          )}
          {recording ? (
            <View style={[s.row, st.pill, st.scrim]}>
              <View style={[s.dot, { backgroundColor: color.danger, opacity: elapsed % 1000 < 500 ? 1 : 0 }]} />
              <Text style={[st.caption, { fontVariant: ['tabular-nums'] }]}>REC 0:{String(Math.floor(elapsed / 1000)).padStart(2, '0')}</Text>
            </View>
          ) : (
            <View style={st.stage}>
              <Text numberOfLines={1} style={[s.overline, { color: color.accentText }]}>{prompt?.label || 'Pulse'}</Text>
            </View>
          )}
        </View>

        <View style={st.center}>
          {phase === 'loading' && <Text style={s.dim}>Loading…</Text>}
          {phase === 'countdown' && (
            <>
              {secs > COUNTDOWN_SECONDS ? (
                <>
                  <Text style={s.title}>Get ready</Text>
                  <Text style={s.dim}>Phone up soon.</Text>
                </>
              ) : (
                <>
                  <CountdownNumber secs={secs} reduceMotion={reduceMotion} />
                  <Text style={[s.subtitle, { fontSize: 20 }]}>Point at the stage.</Text>
                </>
              )}
            </>
          )}
        </View>

        {(holdable || phase === 'done') && (
          <View style={st.bottom}>
            {toast && <Text style={[st.pill, st.caption]}>{toast}</Text>}
            {(phase === 'ready' || phase === 'countdown') && (
              <Text style={[st.pill, st.caption]}>{phase === 'countdown' ? 'Hold to start now' : 'Hold to film · 10 s max'}</Text>
            )}
            <View style={st.controls}>
              {showCamera && holdable && (!recording || canFlipWhileRecording) && (
                <View
                  ref={flipBox}
                  style={st.flip}
                  onLayout={() => flipBox.current?.measureInWindow((x, y, w, h) => { flipRect.current = { x, y, w, h }; })}
                  // While filming, the first finger owns the screen: a second finger here is caught by onTouchStart.
                  pointerEvents={phase === 'recording' ? 'none' : 'auto'}
                >
                <Pressable
                  onPress={flip}
                  hitSlop={12}
                  accessibilityRole="button"
                  accessibilityLabel={facing === 'back' ? 'Switch to the front camera' : 'Switch to the back camera'}
                  style={({ pressed }) => [st.flipInner, pressed && { opacity: 0.7 }]}
                >
                  <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke={color.text} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                    <Path d="M20 7h-3l-1.5-2h-7L7 7H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1Z" />
                    <Path d="M9.5 11.5a3 3 0 0 1 5.2-1.2M14.5 14.5a3 3 0 0 1-5.2 1.2M15 9v1.5h-1.5M9 17v-1.5h1.5" />
                  </Svg>
                </Pressable>
                </View>
              )}
              <HoldTarget
                phase={phase}
                reduceMotion={reduceMotion}
                progress={elapsed / (RECORD_MAX_SECONDS * 1000)}
              />
              {zoom > 0 && holdable && (
                <Text style={[st.zoom, st.pill, st.caption]}>Zoom {Math.round(zoom * 100)}%</Text>
              )}
            </View>
          </View>
        )}
      </SafeAreaView>
    </Pressable>
  );
}

function Saved({ clipId }: { clipId: string }) {
  const clip = useClips().find((item) => item.id === clipId);
  const frame = useThumbnail(clip?.fileUri, clip?.durationMs ?? 0);

  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={st.saved}>
        <View style={[st.inner, { width: 72, height: 72 }]}>
          <Icon name="check" size={38} stroke={3} color={color.accentText} />
        </View>
        <Text style={s.title}>You're in the raffle</Text>
        <Image source={frame} style={st.thumbnail} />
        <UploadBadges state={clip?.state ?? 'waiting'} late={clip?.late} />
        <Button title="My clips" arrow onPress={() => router.replace('/clips')} style={{ alignSelf: 'stretch', marginTop: 20 }} />
        <Button title="Back to home" kind="ghost" onPress={() => router.replace('/')} style={{ alignSelf: 'stretch' }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function CountdownNumber({ secs, reduceMotion }: { secs: number; reduceMotion: boolean }) {
  const [scale] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduceMotion) return scale.setValue(1);
    scale.setValue(1.15);
    Animated.timing(scale, { toValue: 1, duration: 200, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [secs, scale, reduceMotion]);
  return (
    <Animated.Text style={[st.countdown, secs <= 1 && { color: color.accent }, { transform: [{ scale }] }]}>
      {secs}
    </Animated.Text>
  );
}

function HoldTarget({ phase, progress, reduceMotion }: { phase: Phase; progress: number; reduceMotion: boolean }) {
  const [pulse] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduceMotion || (phase !== 'ready' && phase !== 'countdown')) { pulse.setValue(1); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1.08, duration: 800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [phase, pulse, reduceMotion]);

  const done = phase === 'done';
  const showArc = phase === 'recording' || done;
  return (
    <View pointerEvents="none">
      <Animated.View style={{ width: RING * 2, height: RING * 2, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pulse }] }}>
        {showArc && (
          <Svg width={RING * 2} height={RING * 2} style={StyleSheet.absoluteFill}>
            <Circle cx={RING} cy={RING} r={RING - STROKE / 2} stroke={color.text} opacity={0.25} strokeWidth={STROKE} fill="none" />
            <Circle
              cx={RING} cy={RING} r={RING - STROKE / 2}
              stroke={color.accent} strokeWidth={STROKE} fill="none"
              strokeDasharray={`${CIRC} ${CIRC}`}
              strokeDashoffset={done ? 0 : CIRC * (1 - progress)}
              strokeLinecap="round"
              transform={`rotate(-90 ${RING} ${RING})`}
            />
          </Svg>
        )}
        <View style={[st.target, showArc ? st.scrim : st.ring]}>
          <View style={[st.inner, phase === 'recording' && st.innerRec]}>
            {done && <Icon name="check" size={34} stroke={3} color={color.accentText} />}
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

const st = StyleSheet.create({
  saved: { alignItems: 'center', gap: 14, padding: space.md, paddingTop: 36 },
  thumbnail: { width: 190, aspectRatio: 9 / 16, borderRadius: radius.md, backgroundColor: color.surface },
  top: { alignItems: 'center', justifyContent: 'center', marginTop: space.md, minHeight: 32, paddingHorizontal: 56 },
  stage: { paddingVertical: 5, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: color.accent },
  pill: { backgroundColor: 'rgba(0,0,0,0.67)', borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 16 },
  scrim: { backgroundColor: 'rgba(0,0,0,0.6)' },
  caption: { color: color.text, fontSize: 14, fontWeight: '600' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.lg, gap: space.sm },
  countdown: { color: color.text, fontSize: theme.font.countdown, fontWeight: '900', fontVariant: ['tabular-nums'] },
  bottom: { alignItems: 'center', gap: 14, paddingBottom: 54 },
  controls: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  flip: {
    position: 'absolute', left: space.xl, width: 52, height: 52, borderRadius: 26,
    backgroundColor: color.scrim,
  },
  flipInner: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  zoom: { position: 'absolute', right: space.sm },
  target: { width: 84, height: 84, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  ring: { borderWidth: 4, borderColor: color.text },
  inner: { width: 64, height: 64, borderRadius: radius.pill, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
  innerRec: { width: 36, height: 36, borderRadius: 10 },
});
