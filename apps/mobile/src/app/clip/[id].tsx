import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useEvent } from 'expo';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { theme } from '../../theme';
import { s } from '../../ui';
import { useClips } from '../../uploads';
import { feedClip } from '../../feed';
import { api } from '../../session';

const { color, radius, space } = theme;

export default function ClipViewer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const clip = useClips().find(c => c.id === id);
  // Another phone's clip streams from the server, with the key header.
  const other = clip ? undefined : feedClip(id);
  const focused = useIsFocused();

  return (
    <SafeAreaView style={s.screen}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close video"
        onPress={() => router.canGoBack() ? router.back() : router.replace('/')}
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}
      >
        <Svg width={24} height={24} viewBox="0 0 24 24" stroke={color.text} strokeWidth={2} strokeLinecap="round">
          <Path d="M6 6l12 12M18 6 6 18" />
        </Svg>
      </Pressable>
      {focused && <Playback uri={clip?.fileUri ?? other?.videoUrl} headers={other ? api.headers() : undefined} canShare={!!clip} />}
    </SafeAreaView>
  );
}

function Playback({ uri, headers, canShare }: { uri?: string; headers?: Record<string, string>; canShare: boolean }) {
  const { bottom } = useSafeAreaInsets();
  const player = useVideoPlayer(uri ? { uri, headers } : null, p => p.play());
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
      <VideoView style={[s.screen, canShare && { marginBottom: 64 + space.md * 2 }]} player={player} nativeControls contentFit="contain" />
      {canShare && <Pressable
        accessibilityRole="button"
        accessibilityLabel="Share video"
        onPress={share}
        style={({ pressed }) => [styles.share, { bottom: bottom + space.md }, pressed && styles.pressed]}
      >
        <Svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke={color.accentText}
          strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M12 15V3m-5 5 5-5 5 5M4 13v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" />
        </Svg>
      </Pressable>}
    </>
  );
}

const styles = StyleSheet.create({
  close: {
    width: 44, height: 44, margin: space.md, borderRadius: radius.pill,
    backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center',
  },
  share: {
    position: 'absolute', left: space.md, width: 64, height: 64, borderRadius: radius.pill,
    backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center',
  },
  pressed: { opacity: 0.8 },
  error: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.lg },
});
