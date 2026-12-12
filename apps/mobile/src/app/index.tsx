import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { serverNow } from '@pulse/app-kit';
import { Events, Header, Locations, NotInDemo, TabBar, type Tab } from '../Nibiru';
import JoinSheet from '../JoinSheet';
import PulseCard from '../PulseCard';
import Profile from '../Profile';
import SettingsSheet from '../SettingsSheet';
import { useStore } from '../state';
import { theme } from '../theme';
import { s } from '../ui';

const { space } = theme;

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
        <Profile onSettings={() => setSheet('settings')} />
      ) : <NotInDemo tab={tab} />}
      <TabBar tab={tab} onChange={setTab} />
      {sheet === 'join' && <JoinSheet onClose={() => setSheet(null)} />}
      {sheet === 'settings' && <SettingsSheet onClose={() => setSheet(null)} />}
    </View>
  );
}
