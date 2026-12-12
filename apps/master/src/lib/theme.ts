import { StyleSheet } from 'react-native';

export const accent = '#68eaca';
export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0c1015', paddingHorizontal: 12, gap: 8 },
  panel: { flex: 1, gap: 8 },
  list: { paddingVertical: 12, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { color: 'white', fontSize: 21, fontWeight: '700' },
  text: { color: '#e7ecf2', fontSize: 16, fontVariant: ['tabular-nums'] },
  input: { padding: 12, backgroundColor: '#222a35', color: 'white', borderRadius: 8, fontSize: 17 },
  guide: { ...StyleSheet.absoluteFill, margin: 20, borderColor: accent, borderWidth: 2, borderRadius: 10 },
  stop: { backgroundColor: '#a22238', padding: 14, borderRadius: 10 },
});
