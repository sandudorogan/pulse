import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon, type IconName } from './icons';
import { theme } from './theme';
import type { UploadState } from './uploads';

const { color, radius, space, font } = theme;

export function Button({
  title, onPress, kind = 'primary', disabled, arrow, style,
}: { title: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; arrow?: boolean; style?: StyleProp<ViewStyle> }) {
  const bg = kind === 'primary' ? color.accent : kind === 'danger' ? color.danger : 'transparent';
  const fg = kind === 'ghost' ? color.text : color.accentText;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        s.button,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        kind === 'ghost' && s.ghost,
        style,
      ]}
    >
      <Text style={[s.buttonText, { color: fg }]}>{title}</Text>
      {arrow && <Icon name="arrow" size={18} color={fg} />}
    </Pressable>
  );
}

/** 32 pt round button: back and close on modal screens and over the camera. */
export function RoundButton({ icon, label, onPress, style }: { icon: IconName; label: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [s.round, pressed && { opacity: 0.7 }, style]}
    >
      <Icon name={icon} size={18} />
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Dot({ on }: { on: boolean }) {
  return <View style={[s.dot, { backgroundColor: on ? color.ok : color.danger }]} />;
}

export function Badge({ label, tint = color.ok, style }: { label: string; tint?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.badge, { backgroundColor: tint }, style]}>
      <Text style={s.badgeText}>{label}</Text>
    </View>
  );
}

const upload: Record<UploadState, [string, string]> = {
  waiting: ['Waiting', '#AAAAAA'],
  uploading: ['Uploading', color.accent],
  done: ['Sent', color.ok],
  failed: ['Retrying', color.gold],
  rejected: ['Rejected', color.danger],
};

/** Upload state, plus a gold "Late" badge for a late clip (design spec 7.3, 7.4). */
export function UploadBadges({ state, late }: { state: UploadState; late?: boolean }) {
  return (
    <View style={s.row}>
      <Badge label={upload[state][0]} tint={upload[state][1]} />
      {late && <Badge label="Late" tint={color.gold} />}
    </View>
  );
}

/** Bottom sheet: surface, 24 pt top corners, grey handle, black scrim at 70 %. */
export function Sheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <Modal transparent statusBarTranslucent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: color.scrim }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
        <SafeAreaView edges={['bottom']} style={s.sheet}>
          <View style={s.grab} />
          {children}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  pad: { padding: space.lg },
  title: { color: color.text, fontSize: font.title, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { color: color.text, fontSize: font.subtitle, fontWeight: '700' },
  hero: { color: color.text, fontSize: font.hero, fontWeight: '900', letterSpacing: -0.7 },
  body: { color: color.text, fontSize: font.body, lineHeight: 21 },
  dim: { color: color.textDim, fontSize: font.small, lineHeight: 18 },
  label: { color: color.text, fontSize: font.small, fontWeight: '600' },
  overline: { fontSize: font.caption, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.7 },
  link: { color: color.accent, fontSize: font.small, fontWeight: '700' },
  button: {
    height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center',
    flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg,
  },
  ghost: { borderWidth: 1, borderColor: color.text },
  buttonText: { fontSize: font.body, fontWeight: '700' },
  card: {
    backgroundColor: color.surface, borderRadius: radius.md, padding: space.md,
    borderWidth: 1, borderColor: color.border,
  },
  round: {
    width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  badge: { alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3 },
  badgeText: { color: color.accentText, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  sheet: {
    maxHeight: '90%', backgroundColor: color.surface,
    borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet,
  },
  grab: { width: 36, height: 4, borderRadius: 2, alignSelf: 'center', marginTop: 10, marginBottom: space.md, backgroundColor: '#555555' },
});
