// The parts of the NIBIRU app that Pulse sits inside (design spec 6 and 7.1).
// Event names and posters are made-up placeholders.
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Icon, Swirl, type IconName } from './icons';
import { theme } from './theme';
import { s } from './ui';

const { color, space, radius, font } = theme;

type Stops = [number, string][];

function Art({ stops, radial, id }: { stops: Stops; radial?: boolean; id: string }) {
  const Gradient = radial ? RadialGradient : LinearGradient;
  return (
    <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 100">
      <Defs>
        <Gradient id={id} {...(radial ? { cx: '50%', cy: '55%', r: '75%' } : { x1: '30%', y1: '0%', x2: '70%', y2: '100%' })}>
          {stops.map(([offset, c]) => <Stop key={offset} offset={offset} stopColor={c} />)}
        </Gradient>
      </Defs>
      <Rect width="100" height="100" fill={`url(#${id})`} />
    </Svg>
  );
}

export function Header({ onSwirlLongPress, onProfile }: { onSwirlLongPress: () => void; onProfile: () => void }) {
  const { top } = useSafeAreaInsets();
  return (
    <View style={[s.row, styles.header, { paddingTop: top + 6 }]}>
      <Pressable onLongPress={onSwirlLongPress} delayLongPress={600} hitSlop={6} accessibilityLabel="NIBIRU">
        <Swirl size={33} />
      </Pressable>
      <View style={[styles.box, styles.search]}>
        <Icon name="search" size={20} color={color.textDim} />
        <Text style={styles.searchText}>Search artists, events</Text>
      </View>
      <View style={styles.box}><Icon name="bell" size={20} /></View>
      <Pressable style={styles.box} onPress={onProfile} accessibilityRole="button" accessibilityLabel="Profile">
        <Icon name="user" size={20} />
      </Pressable>
    </View>
  );
}

function SectionHead({ title }: { title: string }) {
  return (
    <View style={[s.row, styles.head]}>
      <Text style={[s.title, { flex: 1 }]}>{title}</Text>
      <Text style={s.link}>See all →</Text>
    </View>
  );
}

const events: { name: string; dates: string; venue: string; price: number; art: Stops; radial?: boolean }[] = [
  { name: 'Solar Tide', dates: '23–26 July 2027', venue: 'Nibiru Arena', price: 199, art: [[0, '#2B6CB0'], [0.6, '#F6AD55'], [1, '#1A202C']] },
  { name: 'Loud Days', dates: '7–8 August 2027', venue: 'Nibiru Arena', price: 119, art: [[0.45, '#FF2FA8'], [1, '#3A2A12']], radial: true },
  { name: 'Night Wave', dates: '17–19 July 2027', venue: 'Nibiru Promenade', price: 149, art: [[0, '#3B82F6'], [1, '#F9A8D4']] },
  { name: 'Low Sun', dates: '1–3 August 2027', venue: 'Nibiru Promenade', price: 99, art: [[0, '#7A2CFF'], [1, '#FF93D9']] },
];
const chips = ['Featured', 'Nibiru Promenade', 'Nibiru Arena', 'Nibiru Beach'];

export function Events() {
  const [chip, setChip] = useState(chips[0]);
  const shown = events.filter((e) => chip === 'Featured' || e.venue === chip);
  return (
    <View>
      <SectionHead title="Nibiru Events" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.rail}>
        {chips.map((c) => (
          <Pressable key={c} onPress={() => setChip(c)} style={[styles.chip, c === chip && styles.chipOn]}>
            <Text style={[styles.chipText, c === chip && { color: color.accentText }]}>{c}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={[styles.rail, { gap: space.gap, marginTop: space.gap }]}>
        {shown.map((e, i) => (
          <View key={e.name} style={styles.card}>
            <View style={styles.poster}>
              <Art id={`poster-${i}`} stops={e.art} radial={e.radial} />
              <Text style={styles.posterText}>{e.name}</Text>
            </View>
            <View style={styles.meta}>
              <Text style={styles.cardTitle}>{e.name}</Text>
              <Text style={styles.caption}>{e.dates}</Text>
              <View style={styles.tag}><Text style={styles.tagText}>{e.venue}</Text></View>
              <Text style={s.link}>from {e.price} RON →</Text>
            </View>
          </View>
        ))}
        {!shown.length && <Text style={[s.dim, { paddingVertical: space.xl }]}>No events here yet.</Text>}
      </ScrollView>
    </View>
  );
}

const places: { name: string; line: string; art: Stops }[] = [
  { name: 'Nibiru Promenade', line: 'Live every night', art: [[0, '#FF93D9'], [1, '#7A2CFF']] },
  { name: 'The Beer Garden', line: 'Cold beer, live music', art: [[0, '#DDBB63'], [1, '#7C2D12']] },
];

export function Locations() {
  return (
    <View>
      <SectionHead title="Nibiru Locations" />
      <View style={[s.row, { gap: space.gap, alignItems: 'stretch' }]}>
        {places.map((p, i) => (
          <View key={p.name} style={styles.place}>
            <View style={{ height: 100 }}><Art id={`place-${i}`} stops={p.art} /></View>
            <View style={styles.meta}>
              <Text style={styles.cardTitle}>{p.name}</Text>
              <Text style={styles.caption}>{p.line}</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

export type Tab = 'home' | 'tickets' | 'map' | 'calendar' | 'profile';
const tabs: [Tab, IconName][] = [['home', 'home'], ['tickets', 'ticket'], ['map', 'pin'], ['calendar', 'calendar'], ['profile', 'user']];

export function TabBar({ tab, onChange }: { tab: Tab; onChange: (tab: Tab) => void }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[styles.tabs, { paddingBottom: Math.max(bottom, space.md) }]}>
      {tabs.map(([name, icon]) => name === tab ? (
        <View key={name} style={styles.pill} accessibilityRole="tab" accessibilityState={{ selected: true }}>
          <Icon name={icon} size={18} color={color.accentText} />
          <Text style={[s.overline, { color: color.accentText }]}>{name}</Text>
        </View>
      ) : (
        <Pressable key={name} onPress={() => onChange(name)} hitSlop={10} style={styles.tab} accessibilityRole="tab" accessibilityLabel={name}>
          <Icon name={icon} color="#CCCCCC" />
        </Pressable>
      ))}
    </View>
  );
}

export function NotInDemo({ tab }: { tab: Tab }) {
  return (
    <View style={styles.empty}>
      <Text style={[s.hero, { textTransform: 'capitalize' }]}>{tab}</Text>
      <Text style={s.dim}>Not part of this demo.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: space.md, paddingBottom: space.sm },
  box: {
    width: 40, height: 40, borderRadius: radius.md, backgroundColor: color.surface,
    borderWidth: 1, borderColor: color.border, alignItems: 'center', justifyContent: 'center',
  },
  search: { flex: 1, flexDirection: 'row', justifyContent: 'flex-start', gap: space.sm, paddingHorizontal: 14 },
  searchText: { color: '#CCCCCC', fontSize: 14 },
  head: { marginTop: 22, marginBottom: space.gap },
  bleed: { marginHorizontal: -space.md },
  rail: { paddingHorizontal: space.md, gap: space.sm },
  chip: { height: 34, paddingHorizontal: 14, borderRadius: radius.sm, borderWidth: 1, borderColor: '#333333', justifyContent: 'center' },
  chipOn: { backgroundColor: color.accent, borderColor: color.accent },
  chipText: { color: color.text, fontSize: 14 },
  card: { width: 164, backgroundColor: color.surface, borderRadius: radius.md, overflow: 'hidden' },
  poster: { aspectRatio: 5 / 7, padding: space.gap, justifyContent: 'flex-end' },
  posterText: { color: color.text, fontSize: 24, fontWeight: '900', lineHeight: 24, textTransform: 'uppercase' },
  meta: { padding: space.gap, gap: 2 },
  cardTitle: { color: color.text, fontSize: font.body, fontWeight: '700' },
  caption: { color: color.textDim, fontSize: font.caption },
  tag: { alignSelf: 'flex-start', backgroundColor: color.surfaceHigh, borderRadius: 6, paddingHorizontal: space.sm, paddingVertical: 3, marginVertical: 6 },
  tagText: { color: color.text, fontSize: 11 },
  place: { flex: 1, backgroundColor: color.surface, borderRadius: radius.md, overflow: 'hidden' },
  tabs: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingTop: space.gap, paddingHorizontal: 22, backgroundColor: color.bg,
    borderTopWidth: 1, borderTopColor: color.border,
  },
  tab: { height: 36, justifyContent: 'center' },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: space.sm, height: 36, paddingHorizontal: 20,
    borderRadius: radius.pill, backgroundColor: color.accent,
  },
  empty: { flex: 1, padding: space.md, gap: space.sm },
});
