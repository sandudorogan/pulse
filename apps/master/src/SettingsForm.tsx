import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import type { Settings } from './lib/api';
import { Field, PrimaryButton } from './Controls';
import { styles as s } from './lib/theme';

const labels = {
  server: 'Server address (http://host:8787)',
  key: 'Access key',
  token: 'DeepInfra token (schedule only)',
  night: 'Night date (YYYY-MM-DD)',
  name: 'Device name',
};

export function SettingsForm({ initial, save, cancel }: {
  initial?: Settings;
  save: (settings: Settings) => void;
  cancel?: () => void;
}) {
  const today = new Date();
  const [values, set] = useState(initial ?? {
    server: '', key: '', token: '', name: 'Pulse Master',
    night: new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10),
  });
  const { server, key, night, name, token } = values;
  const valid = /^https?:\/\/[^\s/]+\/*$/.test(server.trim()) && key.trim() && name.trim() &&
    /^\d{4}-\d{2}-\d{2}$/.test(night) && Number.isFinite(Date.parse(night)) &&
    new Date(night).toISOString().startsWith(night);

  return <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={s.list}>
    <View style={s.row}>
      <Text style={s.title}>Settings</Text>
      {cancel && <Pressable accessibilityRole="button" accessibilityLabel="Close settings" hitSlop={12} onPress={cancel}>
        <Text style={s.title}>✕</Text>
      </Pressable>}
    </View>
    {(Object.keys(labels) as (keyof Settings)[]).map(field =>
      <Field key={field} label={labels[field]} value={values[field]}
        autoCorrect={false} autoCapitalize="none" secureTextEntry={field === 'key' || field === 'token'}
        onChangeText={value => set({ ...values, [field]: value })} />
    )}
    <PrimaryButton title="Save and sync" disabled={!valid} onPress={() =>
      save({ server: server.trim().replace(/\/+$/, ''), key: key.trim(), name: name.trim(), night, token: token.trim() })
    } />
  </ScrollView>;
}
