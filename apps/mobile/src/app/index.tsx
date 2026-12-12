import { LEAD_SECONDS } from '@pulse/shared';
import { StyleSheet, Text, View } from 'react-native';

// Placeholder home. It imports from @pulse/shared to prove the workspace link.
export default function Home() {
  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Festival Pulse</Text>
      <Text style={styles.note}>Scaffold. Lead: {LEAD_SECONDS} s</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0b0b0f' },
  title: { color: '#ffffff', fontSize: 28, fontWeight: '700' },
  note: { color: '#9a9aa5', marginTop: 8 },
});
