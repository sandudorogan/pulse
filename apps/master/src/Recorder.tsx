import { SEGMENT_SECONDS, toServerTime, VIDEO } from '@pulse/shared';
import { useBatteryLevel } from 'expo-battery';
import { CameraView } from 'expo-camera';
import { Paths } from 'expo-file-system';
import { useKeepAwake } from 'expo-keep-awake';
import { lockAsync, OrientationLock, unlockAsync } from 'expo-screen-orientation';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Queue } from './lib/segments';
import { PrimaryButton } from './Controls';
import { colors, styles as s } from './lib/theme';

export function Recorder({ offset, queue, recording, lock }: {
  offset: number;
  queue: Queue;
  recording: boolean;
  lock: (value: boolean) => void;
}) {
  useKeepAwake();
  const camera = useRef<CameraView>(null);
  const running = useRef(false);
  const clock = useRef(offset);
  const battery = useBatteryLevel();
  const [ready, setReady] = useState(false);
  const [now, tick] = useState(Date.now);
  const [error, fail] = useState('');
  const { sent, skipped, recorded, link } = queue.status();

  useEffect(() => { clock.current = offset; }, [offset]);
  useEffect(() => {
    void lockAsync(OrientationLock.LANDSCAPE).catch(() => fail('Turn the phone sideways and reopen Recorder.'));
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => {
      running.current = false;
      clearInterval(timer);
      void unlockAsync();
    };
  }, []);

  async function start() {
    if (running.current) return;
    running.current = true;
    lock(true);
    fail('');
    try {
      while (running.current && camera.current) {
        const startedAt = toServerTime(Date.now(), clock.current);
        const start = performance.now();
        const video = await camera.current.recordAsync({ maxDuration: SEGMENT_SECONDS, codec: VIDEO.codec });
        if (!video) throw new Error('No video saved.');
        queue.save(video.uri, startedAt, Math.round(performance.now() - start));
      }
    } catch {
      fail('Recording stopped. Check storage and try again.');
    } finally {
      running.current = false;
      lock(false);
    }
  }

  function stop() {
    running.current = false;
    camera.current?.stopRecording();
  }

  const linkColor = link === 'Mac · retrying' ? colors.gold : link === 'Mac · ready' ? colors.muted : colors.success;
  return <View style={s.camera}>
    <CameraView style={StyleSheet.absoluteFill} ref={camera} mode="video" facing="back"
      videoQuality={VIDEO.quality} videoBitrate={VIDEO.bitrate}
      onCameraReady={() => setReady(true)} onMountError={() => fail('Camera unavailable. Reopen Recorder.')} />
    <View style={s.row}>
      <View style={[s.row, s.bar]}>
        {recording && <>
          <View style={[s.dot, { backgroundColor: colors.danger }]} />
          <Text style={[s.overline, { color: colors.danger }]}>REC</Text>
        </>}
        <Text style={[s.title, s.numbers]}>{new Date(toServerTime(now, offset)).toTimeString().slice(0, 8)}</Text>
      </View>
      <View style={s.bar}><Text style={[s.label, { color: linkColor }]}>{link}</Text></View>
    </View>
    {!!error && <View style={[s.bar, { alignSelf: 'center' }]}><Text style={s.error}>{error}</Text></View>}
    <View style={s.row}>
      <View style={[s.row, s.bar, { flexShrink: 1, flexWrap: 'wrap' }]}>
        <Text style={[s.body, s.numbers]}>{sent} / {recorded} sent</Text>
        {skipped > 0 && <Text style={s.error}>{skipped} unreadable</Text>}
        <Text style={s.body}>{battery < 0 ? 'Battery unknown' : `${Math.round(battery * 100)}% battery`}</Text>
        <Text style={s.body}>{(Paths.availableDiskSpace / 1e9).toFixed(1)} GB free</Text>
      </View>
      {recording ? <Pressable accessibilityRole="button" onLongPress={stop} delayLongPress={900}
        style={[s.action, { backgroundColor: colors.scrim, borderColor: colors.danger }]}>
        <Text style={[s.buttonText, { color: colors.danger }]}>Hold to stop</Text>
      </Pressable> : <PrimaryButton floating title="Record" disabled={!ready} onPress={start} />}
    </View>
  </View>;
}
