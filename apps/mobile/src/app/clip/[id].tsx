import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useEvent } from 'expo';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { theme } from '../../theme';
import { s } from '../../ui';
import { useClips } from '../../uploads';

const { color, radius, space } = theme;

export default function ClipViewer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const clip = useClips().find(c => c.id === id);
  const focused = useIsFocused();
  const { top } = useSafeAreaInsets();

  return (
    <View style={s.screen}>
      {focused && <Playback uri={clip?.fileUri} />}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close video"
        onPress={() => router.canGoBack() ? router.back() : router.replace('/')}
        style={({ pressed }) => [styles.close, { top: top + space.md }, pressed && styles.pressed]}
      >
        <Svg width={24} height={24} viewBox="0 0 24 24" stroke={color.text} strokeWidth={2} strokeLinecap="round">
          <Path d="M6 6l12 12M18 6 6 18" />
        </Svg>
      </Pressable>
    </View>
  );
}

function Playback({ uri }: { uri?: string }) {
  const { bottom } = useSafeAreaInsets();
  const player = useVideoPlayer(uri ?? null, p => p.play());
  const { status } = useEvent(player, 'statusChange', { status: player.status });

  if (!uri || status === 'error') {
    return (
      <View style={styles.error}>
        <Text style={s.body}>Can’t play this clip. Open another from the timeline.</Text>
      </View>
    );
  }

  const share = async () => {
    player.pause();
    try {
      const { shareAsync } = await import('expo-sharing');
      await shareAsync(uri, { mimeType: 'video/mp4' });
    } catch {
      Alert.alert('Can’t share this clip', 'Try again from the timeline.');
    }
  };

  return (
    <>
      <VideoView style={s.screen} player={player} nativeControls contentFit="contain" />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Share video"
        onPress={share}
        style={({ pressed }) => [styles.share, { bottom: bottom + space.md }, pressed && styles.pressed]}
      >
        <Svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke={color.accentText}
          strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M12 15V3m-5 5 5-5 5 5M4 13v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" />
        </Svg>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  close: {
    position: 'absolute', left: space.md, width: 44, height: 44, borderRadius: radius.pill,
    backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center',
  },
  share: {
    position: 'absolute', right: space.md, width: 64, height: 64, borderRadius: radius.pill,
    backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center',
  },
  pressed: { opacity: 0.8 },
  error: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.lg },
});
