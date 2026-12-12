import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Image, Text, View } from 'react-native';
import { colors, radius, styles as s } from './lib/theme';

export function ProgramScan({ photo }: { photo: string }) {
  const [position] = useState(() => new Animated.Value(0));
  const [reduceMotion, reduce] = useState(true);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(reduce);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', reduce);
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (reduceMotion) return;
    const sweep = (toValue: number) => Animated.timing(position, {
      toValue, duration: 1500, useNativeDriver: true,
    });
    const scan = Animated.loop(Animated.sequence([sweep(1), sweep(0)]));
    scan.start();
    return () => scan.stop();
  }, [position, reduceMotion]);

  const translateY = position.interpolate({ inputRange: [0, 1], outputRange: [0, 158] });
  return <View style={[s.panel, { justifyContent: 'center', alignItems: 'center' }]}>
    <View style={{ width: '100%', height: 160, borderRadius: radius, overflow: 'hidden', backgroundColor: colors.surface }}>
      <Image source={{ uri: 'data:image/jpeg;base64,' + photo }} resizeMode="contain"
        style={{ width: '100%', height: '100%', opacity: 0.7 }} />
      {!reduceMotion && <Animated.View style={{ position: 'absolute', width: '100%', height: 2,
        backgroundColor: colors.pink, shadowColor: colors.pink, shadowOpacity: 1, shadowRadius: 8,
        shadowOffset: { width: 0, height: 0 }, transform: [{ translateY }] }} />}
    </View>
    <Text accessibilityRole="progressbar" style={s.subtitle}>Reading schedule…</Text>
  </View>;
}
