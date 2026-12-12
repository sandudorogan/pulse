import { useMemo, useState } from 'react';
import { Alert, Animated, PanResponder, Platform, Pressable, Share, StyleSheet, Text, useAnimatedValue, useWindowDimensions, View } from 'react-native';
import { Slider } from '@expo/ui/community/slider';
import { useEvent } from 'expo';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { theme } from '../../theme';
import { s } from '../../ui';
import { useClips } from '../../uploads';

const { color, radius, space } = theme;

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export default function ClipViewer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [current, setCurrent] = useState(id);
  const clips = useClips();
  const timeline = useMemo(() => [...clips].sort((a, b) => a.recordedAt - b.recordedAt), [clips]);
  const index = timeline.findIndex(c => c.id === current);
  const { height } = useWindowDimensions();
  const closeThreshold = height / 3;
  const dismiss = useAnimatedValue(0);
  const offset = useAnimatedValue(0);
  const swipe = useMemo(() => {
    function settle() {
      dismiss.setValue(0);
      Animated.timing(offset, { toValue: 0, duration: 180, useNativeDriver: true }).start();
    }

    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) => Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx),
      onPanResponderGrant: () => offset.stopAnimation(),
      onPanResponderMove: (_, { dy }) => {
        offset.setValue(Math.min(dy, closeThreshold));
        dismiss.setValue(Math.max(0, dy - closeThreshold));
      },
      onPanResponderTerminate: settle,
      onPanResponderRelease: (_, { dy }) => {
        if (dy >= closeThreshold) return close();
        const step = dy < 0 ? 1 : -1;
        const target = timeline[index + step];
        if (Math.abs(dy) >= 48 && index >= 0 && target) {
          setCurrent(target.id);
          offset.setValue(step * height);
        }
        settle();
      },
    });
  }, [closeThreshold, dismiss, height, index, offset, timeline]);
  const focused = useIsFocused();
  const { top } = useSafeAreaInsets();

  return (
    <Animated.View
      {...swipe.panHandlers}
      testID={`clip-${current}`}
      style={[s.screen, { transform: [{ translateY: dismiss }] }]}
    >
      {focused && <Playback key={current} uri={timeline[index]?.fileUri} offset={offset} />}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close video"
        onPress={close}
        style={({ pressed }) => [styles.corner, { left: space.md, top: top + space.md }, pressed && styles.pressed]}
      >
        <Svg width={24} height={24} viewBox="0 0 24 24" stroke={color.text} strokeWidth={2} strokeLinecap="round">
          <Path d="M6 6l12 12M18 6 6 18" />
        </Svg>
      </Pressable>
    </Animated.View>
  );
}

function Playback({ uri, offset }: { uri?: string; offset: Animated.Value }) {
  const player = useVideoPlayer(uri ?? null, p => p.play());
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });

  const { top } = useSafeAreaInsets();

  if (!uri || status === 'error') {
    return (
      <View style={styles.error}>
        <Text style={s.body}>Can’t play this clip. Open another from the timeline.</Text>
      </View>
    );
  }

  const share = async () => {
    try {
      if (Platform.OS === 'ios') return await Share.share({ url: uri });
      const { shareAsync } = await import('expo-sharing');
      await shareAsync(uri, { mimeType: 'video/mp4' });
    } catch {
      Alert.alert('Can’t share this clip', 'Try again from the timeline.');
    }
  };

  const toggle = () => {
    if (player.playing) return player.pause();
    if (player.currentTime >= player.duration) player.replay();
    player.play();
  };

  return (
    <>
      <Animated.View style={[s.screen, { transform: [{ translateY: offset }] }]}>
        <VideoView style={s.screen} player={player} nativeControls={false} contentFit="contain" />
      </Animated.View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isPlaying ? 'Pause video' : 'Resume video'}
        style={StyleSheet.absoluteFill}
        onPress={toggle}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Share video"
        onPress={share}
        style={({ pressed }) => [styles.corner, { right: space.md, top: top + space.md }, pressed && styles.pressed]}
      >
        <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color.text}
          strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M12 15V3m-5 5 5-5 5 5M4 13v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" />
        </Svg>
      </Pressable>
      {!isPlaying && status === 'readyToPlay' && (
        <Controls player={player} onPlay={toggle} />
      )}
    </>
  );
}

function seek(player: VideoPlayer, time: number) {
  player.currentTime = time;
}

function Controls({ player, onPlay }: { player: VideoPlayer; onPlay: () => void }) {
  const { bottom } = useSafeAreaInsets();
  const [time, setTime] = useState(() => player.currentTime);

  return (
    <View style={[styles.controls, { bottom: bottom + space.md }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Play video"
        onPress={onPlay}
        style={({ pressed }) => [styles.action, pressed && styles.pressed]}
      >
        <Svg width={24} height={24} viewBox="0 0 24 24">
          <Path d="M6 4v16l14-8z" fill={color.text} />
        </Svg>
      </Pressable>
      <Slider
        accessibilityLabel="Video position"
        style={styles.slider}
        minimumTrackTintColor={color.accent}
        maximumValue={player.duration}
        value={time}
        onValueChange={value => {
          setTime(value);
          seek(player, value);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  corner: {
    position: 'absolute', width: 44, height: 44, borderRadius: radius.pill,
    backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center',
  },
  controls: {
    position: 'absolute', left: space.md, right: space.md, flexDirection: 'row', alignItems: 'center',
    backgroundColor: color.scrim, borderRadius: radius.pill, padding: space.sm, gap: space.sm,
  },
  action: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  slider: { flex: 1 },
  pressed: { opacity: 0.8 },
  error: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.lg },
});
