// My clips: the phone's own clips with their upload state.
import { FlatList, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { retryNow, useClips, type QueuedClip } from '../uploads';
import { Card, s } from '../ui';
import { theme } from '../theme';

const LABEL: Record<QueuedClip['state'], string> = {
  waiting: 'Waiting to upload',
  uploading: 'Uploading…',
  done: 'Uploaded ✓',
  failed: 'Upload failed, retrying',
};

export default function Clips() {
  const clips = useClips();
  return (
    <SafeAreaView style={s.screen}>
      <View style={[s.row, { justifyContent: 'space-between', padding: theme.space.lg }]}>
        <Text style={s.title}>My clips</Text>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={16}>
          <Text style={[s.title, { color: theme.color.textDim }]}>✕</Text>
        </Pressable>
      </View>
      <FlatList
        data={clips}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ paddingHorizontal: theme.space.lg, gap: theme.space.sm }}
        ListEmptyComponent={<Text style={s.dim}>No clips yet. Wait for the next pulse.</Text>}
        renderItem={({ item }) => (
          <Card style={{ gap: 4 }}>
            <Text style={s.body}>{item.label || 'Pulse'} · {(item.durationMs / 1000).toFixed(1)} s{item.late ? ' · late' : ''}</Text>
            <Text style={[s.dim, { color: item.state === 'done' ? theme.color.ok : theme.color.textDim }]}>
              {new Date(item.recordedAt).toLocaleTimeString()} · {LABEL[item.state]}
            </Text>
            {item.state === 'failed' && (
              <Pressable onPress={() => retryNow(item.id)}>
                <Text style={[s.dim, { color: theme.color.accent }]}>Retry now · {item.error}</Text>
              </Pressable>
            )}
          </Card>
        )}
      />
    </SafeAreaView>
  );
}
