import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { serverNow } from '@pulse/app-kit';
import { Events, Header, Locations, NotInDemo, TabBar, type Tab } from '../Nibiru';
import JoinSheet from '../JoinSheet';
import PulseCard from '../PulseCard';
import SettingsSheet from '../SettingsSheet';
import { Icon } from '../icons';
import { useStore } from '../state';
import { theme } from '../theme';
import { s } from '../ui';

const { color, space } = theme;

export default function Home() {
  const offset = useStore((st) => st.clockOffsetMs);
  const [tab, setTab] = useState<Tab>('home');
  const [sheet, setSheet] = useState<'join' | 'settings' | null>(null);
  const [now, setNow] = useState(() => serverNow(offset));

  useFocusEffect(useCallback(() => {
    const tick = () => setNow(serverNow(offset));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [offset]));
  useFocusEffect(useCallback(() => () => setSheet(null), []));

  return (
    <View style={s.screen}>
      <Header onSwirlLongPress={() => setSheet('settings')} onProfile={() => setTab('profile')} />
      {tab === 'home' ? (
        <ScrollView contentContainerStyle={{ paddingHorizontal: space.md, paddingBottom: space.xl }}>
          <PulseCard now={now} onJoin={() => setSheet('join')} />
          <Events />
          <Locations />
        </ScrollView>
      ) : tab === 'profile' ? (
        <View style={{ padding: space.md, gap: space.md }}>
          <Text style={s.hero}>Profile</Text>
          <Pressable
            onPress={() => router.push('/clips')}
            style={({ pressed }) => [s.card, s.row, pressed && { opacity: 0.8 }]}
          >
            <Icon name="film" size={20} />
            <Text style={[s.body, { flex: 1, fontWeight: '700' }]}>My clips</Text>
            <Icon name="arrow" size={18} color={color.accent} />
          </Pressable>
          <Text style={s.dim}>The rest of the profile is not part of this demo.</Text>
        </View>
      ) : <NotInDemo tab={tab} />}
      <TabBar tab={tab} onChange={setTab} />
      {sheet === 'join' && <JoinSheet onClose={() => setSheet(null)} />}
      {sheet === 'settings' && <SettingsSheet onClose={() => setSheet(null)} />}
    </View>
  );
}
