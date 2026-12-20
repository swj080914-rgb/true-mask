import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { C } from './ui';
import { MaskIcon, useReduceMotion } from './Mascot';
import { COPY } from './copy';

/**
 * 홈 왼쪽 가장자리에 살짝 나와 있는 "직전 게임" 탭.
 * 홈을 오른쪽으로 밀거나(스와이프) 이 탭을 누르면 직전 게임 결과가 왼쪽에서 들어온다.
 * 아직 열어 볼 수 있는 질문이 있으면 금색 점이 붙고, 가끔 오른쪽으로 살짝 움직여 밀 수 있다는 걸 알려준다.
 */
export function LastGameTab({ onPress, dot }: { onPress: () => void; dot: boolean }) {
  const reduce = useReduceMotion();
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) return;
    const nudge = Animated.loop(
      Animated.sequence([
        Animated.delay(2600),
        Animated.timing(x, { toValue: 7, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(x, { toValue: 0, duration: 380, easing: Easing.bounce, useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    nudge.start();
    return () => nudge.stop();
  }, [reduce, x]);

  return (
    <Animated.View style={[s.wrap, { transform: [{ translateX: x }] }]}>
      <Pressable
        testID="last-game"
        accessibilityRole="button"
        accessibilityLabel={COPY.lastGameButton}
        onPress={onPress}
        hitSlop={{ top: 8, bottom: 8, right: 12 }}
        style={({ pressed }) => [s.tab, pressed && { opacity: 0.7 }]}
      >
        <MaskIcon width={20} />
        <View style={s.words}>
          {COPY.lastGameTab.split('').map((ch, i) => (
            <Text key={i} style={s.ch}>{ch}</Text>
          ))}
        </View>
        <Text style={s.arrow}>›</Text>
        {dot && <View testID="last-game-dot" style={s.dot} />}
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, top: 12, zIndex: 20 },
  tab: {
    alignItems: 'center', gap: 4, paddingVertical: 10, paddingLeft: 4, paddingRight: 6,
    backgroundColor: C.card, borderColor: C.goldDark, borderWidth: 2, borderLeftWidth: 0,
    borderTopRightRadius: 14, borderBottomRightRadius: 14,
  },
  words: { alignItems: 'center' },
  ch: { color: C.gold, fontSize: 12, fontWeight: '900', lineHeight: 14 },
  arrow: { color: C.gold, fontSize: 18, fontWeight: '900', lineHeight: 18 },
  dot: {
    position: 'absolute', top: -4, right: -4, width: 10, height: 10, borderRadius: 5,
    backgroundColor: C.gold, borderWidth: 2, borderColor: C.bg,
  },
});
