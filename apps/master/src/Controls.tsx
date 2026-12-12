import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';
import { colors as c, gap, inputHeight, radius, styles as s } from './lib/theme';

type ButtonProps = { title: string; onPress: () => void; disabled?: boolean };

export function PrimaryButton({ title, disabled, onPress, floating }: ButtonProps & { floating?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={({ pressed }) => [floating ? s.action : s.button, styles.primary, disabled ? styles.disabled : pressed && styles.pressed]}>
    <Text style={[s.buttonText, styles.active]}>{title}</Text>
  </Pressable>;
}

export function SecondaryButton({ title, onPress, disabled }: ButtonProps) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.button, styles.secondary, disabled ? styles.disabled : pressed && styles.pressed]}>
    <Text style={s.buttonText}>{title}</Text>
  </Pressable>;
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const [focused, focus] = useState(false);
  return <View style={{ gap: 6 }}>
    <Text style={s.label}>{label}</Text>
    <TextInput {...props} accessibilityLabel={label} selectionColor={c.pink}
      onFocus={() => focus(true)} onBlur={() => focus(false)}
      style={[s.body, styles.input, focused && { borderColor: c.pink }]} />
  </View>;
}

export function Segmented({ video, disabled, onChange }: {
  video: boolean; disabled: boolean; onChange: (video: boolean) => void;
}) {
  return <View style={styles.tabs}>
    {['Schedule', 'Recorder'].map((title, index) => {
      const selected = video === (index === 1);
      return <Pressable key={title} accessibilityRole="tab" accessibilityState={{ selected }}
        disabled={disabled || selected} onPress={() => onChange(index === 1)}
        style={[styles.tab, selected && styles.primary]}>
        <Text style={[s.buttonText, selected && styles.active]}>{title}</Text>
      </Pressable>;
    })}
  </View>;
}

export function Badge({ text, color }: { text: string; color: string }) {
  return <Text style={[s.overline, styles.badge, { backgroundColor: color }]}>{text}</Text>;
}

const styles = StyleSheet.create({
  primary: { backgroundColor: c.pink },
  active: { color: c.onPink },
  secondary: { borderWidth: 1, borderColor: c.text },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.5 },
  input: { height: inputHeight, paddingHorizontal: gap, borderRadius: radius,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.surface2 },
  tabs: { flexDirection: 'row', borderRadius: 99, backgroundColor: c.surface, padding: 4 },
  tab: { flex: 1, height: inputHeight, borderRadius: 99, alignItems: 'center', justifyContent: 'center' },
  badge: { color: c.bg, borderRadius: 99, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 4 },
});
