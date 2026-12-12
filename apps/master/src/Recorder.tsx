import { SEGMENT_SECONDS, toServerTime, VIDEO } from '@pulse/shared';
import { useBatteryLevel } from 'expo-battery';
import { CameraView } from 'expo-camera';
import { Paths } from 'expo-file-system';
import { useKeepAwake } from 'expo-keep-awake';
import { lockAsync, OrientationLock, unlockAsync } from 'expo-screen-orientation';
import { useEffect, useRef, useState } from 'react';
import { Button, Pressable, Text, View } from 'react-native';
import type { Queue } from './lib/segments';
import { accent, styles as s } from './lib/theme';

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
  const { sent, recorded, link } = queue.status();

  useEffect(() => { clock.current = offset; }, [offset]);
  useEffect(() => {
    void lockAsync(OrientationLock.LANDSCAPE).catch(e => fail(String(e)));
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
    } catch (e) {
      fail(String(e));
    } finally {
      running.current = false;
      lock(false);
    }
  }

  function stop() {
    running.current = false;
    camera.current?.stopRecording();
  }

  return <View style={s.panel}>
    <View style={s.row}>
      <Text style={s.title}>{new Date(toServerTime(now, offset)).toTimeString().slice(0, 8)}</Text>
      <Text style={s.text}>{link}</Text>
    </View>
    <CameraView style={s.panel} ref={camera} mode="video" facing="back"
      videoQuality={VIDEO.quality} videoBitrate={VIDEO.bitrate}
      onCameraReady={() => setReady(true)} onMountError={e => fail(e.message)} />
    {!!error && <Text style={s.text}>{error}</Text>}
    <View style={s.row}>
      <Text style={s.text}>{sent} / {recorded} sent</Text>
      <Text style={s.text}>{battery < 0 ? 'Battery unknown' : `${Math.round(battery * 100)}% battery`}</Text>
      <Text style={s.text}>{(Paths.availableDiskSpace / 1e9).toFixed(1)} GB free</Text>
      {recording ? <Pressable accessibilityRole="button" onLongPress={stop} delayLongPress={900} style={s.stop}>
        <Text style={s.text}>Hold to stop</Text>
      </Pressable> : <Button color={accent} title="Record" disabled={!ready} onPress={start} />}
    </View>
  </View>;
}
