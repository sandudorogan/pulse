// The NIBIRU home around Pulse (docs/design-spec.md 6 and 7.1): header, the Pulse card,
// "Nibiru Events" with chips and placeholder posters, and the tab bar. Only Home works.
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SWIRL_PATH } from './nibiruSwirl';
import { theme } from './theme';
import { s } from './ui';

const { color, radius, space, font } = theme;
const notInDemo = () => Alert.alert('Not part of this demo', 'Only Home and Festival Pulse work here.');

function Icon({ d, size = 20, stroke = color.text }: { d: string; size?: number; stroke?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d={d} />
    </Svg>
  );
}

const ICON = {
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.3-4.3',
  bell: 'M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  ticket: 'M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4zM14 7v10',
  map: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  calendar: 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4',
  arrow: 'M5 12h14M13 6l6 6-6 6',
};

/** Swirl 32 pt, search field, then square icon buttons. Profile opens the Pulse settings. */
export function NibiruHeader({ onProfile }: { onProfile: () => void }) {
  const { top } = useSafeAreaInsets();
  return (
    <View style={[st.header, { paddingTop: top + space.sm }]}>
      <Svg width={32} height={32} viewBox="0 0 24 24" accessibilityLabel="NIBIRU">
        <Path d={SWIRL_PATH} fill={color.text} />
      </Svg>
      <Pressable style={st.search} onPress={notInDemo} accessibilityRole="search">
        <Icon d={ICON.search} size={18} stroke={color.textDim} />
        <Text style={st.searchText}>Search artists, events</Text>
      </Pressable>
      <Pressable style={st.square} onPress={notInDemo} accessibilityRole="button" accessibilityLabel="Notifications">
        <Icon d={ICON.bell} />
      </Pressable>
      <Pressable style={st.square} onPress={onProfile} accessibilityRole="button" accessibilityLabel="Profile and Pulse settings">
        <Icon d={ICON.user} />
      </Pressable>
    </View>
  );
}

/** Solid pink while a prompt is open: the whole card opens Record. */
export function FilmNowCard({ minutesLeft, onPress }: { minutesLeft: number; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Film now"
      style={({ pressed }) => [st.filmNow, pressed && { opacity: 0.85 }]}>
      <View style={{ flex: 1 }}>
        <Text style={[st.filmTitle]}>Film now</Text>
        <Text style={st.filmSub}>{minutesLeft <= 1 ? 'Less than a minute left' : `${minutesLeft} min left`}</Text>
      </View>
      <Icon d={ICON.arrow} size={24} stroke={color.accentText} />
    </Pressable>
  );
}

/** Joined and waiting: "You're in" with a green dot while connected. */
export function YoureInCard({ connected }: { connected: boolean }) {
  return (
    <View style={st.inCard}>
      <View style={[s.row, { gap: space.sm }]}>
        <View style={[st.dot, { backgroundColor: connected ? color.ok : color.textDim }]} />
        <Text style={st.inTitle}>You’re in</Text>
      </View>
      <Text style={s.dim}>Keep your phone close.</Text>
    </View>
  );
}

const EVENTS = [
  { name: 'Solar Tide', date: '23–26 July 2027', price: 'from 199 RON', from: '#2B3A67', to: '#F2A65A' },
  { name: 'Loud Days', date: '7–8 August 2027', price: 'from 119 RON', from: '#120012', to: color.accent },
  { name: 'Night Wave', date: '17–19 July 2027', price: 'from 149 RON', from: '#0B1E3A', to: '#7B5CFF' },
];
const CHIPS = ['Featured', 'Nibiru Promenade', 'Nibiru Arena'];

function Poster({ name, from, to, id }: { name: string; from: string; to: string; id: string }) {
  return (
    <View style={st.poster}>
      <Svg width="100%" height="100%" viewBox="0 0 50 70" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={from} />
            <Stop offset="1" stopColor={to} />
          </LinearGradient>
          <RadialGradient id={`r${id}`} cx="0.5" cy="0.45" r="0.5">
            <Stop offset="0" stopColor={to} stopOpacity={0.9} />
            <Stop offset="1" stopColor={to} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="50" height="70" fill={`url(#g${id})`} />
        <Circle cx="25" cy="30" r="22" fill={`url(#r${id})`} />
      </Svg>
      <Text style={st.posterName}>{name.toUpperCase()}</Text>
    </View>
  );
}

/** "Nibiru Events": section head, chips and placeholder event cards (made-up names). */
export function NibiruEvents() {
  const [chip, setChip] = useState(CHIPS[0]);
  return (
    <View style={{ gap: space.gap }}>
      <View style={s.row}>
        <Text style={[s.title, { flex: 1 }]}>Nibiru Events</Text>
        <Pressable onPress={notInDemo}><Text style={st.seeAll}>See all →</Text></Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        {CHIPS.map((c) => (
          <Pressable key={c} onPress={() => setChip(c)} style={[st.chip, c === chip && st.chipOn]}>
            <Text style={[st.chipText, c === chip && { color: color.accentText }]}>{c}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.gap }}>
        {EVENTS.map((e, i) => (
          <Pressable key={e.name} onPress={notInDemo} style={st.event}>
            <Poster name={e.name} from={e.from} to={e.to} id={String(i)} />
            <Text style={st.eventName}>{e.name}</Text>
            <Text style={s.dim}>{e.date}</Text>
            <Text style={st.tag}>Nibiru Arena</Text>
            <Text style={st.price}>{e.price} →</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

export const TAB_BAR_HEIGHT = 64;

/** Five NIBIRU tabs; Home is the pink pill. The others are not part of the demo. */
export function NibiruTabBar() {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[st.tabs, { paddingBottom: bottom + space.sm }]}>
      <View style={st.homePill}>
        <Icon d={ICON.home} size={18} stroke={color.accentText} />
        <Text style={st.homeText}>HOME</Text>
      </View>
      {[ICON.ticket, ICON.map, ICON.calendar, ICON.user].map((d, i) => (
        <Pressable key={i} onPress={notInDemo} hitSlop={8} accessibilityRole="button"
          accessibilityLabel={['Tickets', 'Map', 'Calendar', 'Profile'][i]}>
          <Icon d={d} size={22} />
        </Pressable>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md },
  search: {
    flex: 1, height: 40, borderRadius: radius.pill, backgroundColor: color.surface, borderWidth: 1, borderColor: color.border,
    flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md,
  },
  searchText: { color: color.textDim, fontSize: font.small },
  square: {
    width: 40, height: 40, borderRadius: radius.md, borderWidth: 1, borderColor: color.border,
    alignItems: 'center', justifyContent: 'center',
  },
  filmNow: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md,
    borderRadius: radius.md, backgroundColor: color.accent,
  },
  filmTitle: { color: color.accentText, fontSize: font.subtitle, fontWeight: '800' },
  filmSub: { color: color.accentText, fontSize: font.small, opacity: 0.75, marginTop: 2 },
  inCard: { gap: space.xs, padding: space.md, borderRadius: radius.md, backgroundColor: color.surface, borderWidth: 1, borderColor: color.border },
  inTitle: { color: color.text, fontSize: font.subtitle, fontWeight: '800' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  seeAll: { color: color.accent, fontSize: font.small, fontWeight: '700' },
  chip: { height: 32, paddingHorizontal: space.md, borderRadius: radius.sm, borderWidth: 1, borderColor: color.border, justifyContent: 'center' },
  chipOn: { backgroundColor: color.accent, borderColor: color.accent },
  chipText: { color: color.text, fontSize: font.small, fontWeight: '600' },
  event: { width: 164, gap: 4 },
  poster: { width: 164, aspectRatio: 5 / 7, borderRadius: radius.md, overflow: 'hidden', justifyContent: 'flex-end', padding: space.sm, marginBottom: 4 },
  posterName: { color: color.text, fontSize: 22, fontWeight: '900', lineHeight: 22 },
  eventName: { color: color.text, fontSize: font.body, fontWeight: '700' },
  tag: {
    alignSelf: 'flex-start', color: color.text, fontSize: font.caption, backgroundColor: color.surfaceHigh,
    borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: 2, overflow: 'hidden',
  },
  price: { color: color.accent, fontSize: font.small, fontWeight: '700' },
  tabs: {
    position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: space.lg, paddingTop: space.sm, backgroundColor: color.bg, borderTopWidth: 1, borderTopColor: color.border,
  },
  homePill: {
    height: 36, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.md,
    borderRadius: radius.pill, backgroundColor: color.accent,
  },
  homeText: { color: color.accentText, fontSize: font.caption, fontWeight: '800', letterSpacing: 0.5 },
});
