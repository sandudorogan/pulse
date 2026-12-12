import { StyleSheet } from 'react-native';

export const colors = {
  bg: '#000000', surface: '#111111', surface2: '#1A1A1A', line: '#242424',
  text: '#FFFFFF', muted: 'rgba(255,255,255,0.6)', pink: '#FF93D9', onPink: '#000000',
  success: '#74CA3B', danger: '#FF6A6A', gold: '#DDBB63', scrim: 'rgba(0,0,0,0.7)',
};

export const margin = 16, gap = 12, radius = 12, inputHeight = 44, buttonHeight = 48;
const { text, muted, surface, pink, danger } = colors;

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: margin, gap },
  panel: { flex: 1, gap },
  list: { paddingVertical: gap, gap },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap },
  title: { color: text, fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { color: text, fontSize: 17, fontWeight: '700' },
  body: { color: text, fontSize: 15, fontWeight: '400' },
  label: { color: muted, fontSize: 13, fontWeight: '600' },
  caption: { color: muted, fontSize: 12, fontWeight: '400' },
  overline: { color: text, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  error: { color: danger, fontSize: 15 },
  numbers: { fontVariant: ['tabular-nums'] },
  card: { backgroundColor: surface, borderRadius: radius, padding: margin },
  guide: { ...StyleSheet.absoluteFill, margin, borderColor: pink, borderWidth: 2, borderRadius: radius },
  bar: { backgroundColor: colors.scrim, paddingHorizontal: gap, paddingVertical: 8 },
  button: { height: buttonHeight, borderRadius: radius, paddingHorizontal: margin,
    alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: text, fontSize: 15, fontWeight: '700' },
});
