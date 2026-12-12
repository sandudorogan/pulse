import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { theme } from './theme';

export function Button({
  title, onPress, kind = 'primary', disabled, style,
}: { title: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const bg = kind === 'primary' ? theme.color.accent : kind === 'danger' ? theme.color.danger : 'transparent';
  const fg = kind === 'primary' ? theme.color.accentText : theme.color.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        s.button,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        kind === 'ghost' && s.ghost,
        style,
      ]}
    >
      <Text style={[s.buttonText, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Dot({ on }: { on: boolean }) {
  return <View style={[s.dot, { backgroundColor: on ? theme.color.ok : theme.color.danger }]} />;
}

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.bg },
  pad: { padding: theme.space.lg },
  title: { color: theme.color.text, fontSize: theme.font.title, fontWeight: '800', letterSpacing: -0.3 },
  hero: { color: theme.color.text, fontSize: theme.font.hero, fontWeight: '900', letterSpacing: -0.8 },
  body: { color: theme.color.text, fontSize: theme.font.body, lineHeight: 21 },
  dim: { color: theme.color.textDim, fontSize: theme.font.small, lineHeight: 18 },
  button: {
    height: 48, borderRadius: theme.radius.md, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: theme.space.lg,
  },
  ghost: { borderWidth: 1, borderColor: theme.color.text },
  buttonText: { fontSize: theme.font.body, fontWeight: '800' },
  card: {
    backgroundColor: theme.color.surface, borderRadius: theme.radius.md, padding: theme.space.md,
    borderWidth: 1, borderColor: theme.color.border,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
});
