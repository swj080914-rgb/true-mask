import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { C } from './ui';
import { MaskIcon, useReduceMotion } from './Mascot';
import { COPY } from './copy';

const NATIVE = Platform.OS !== 'web';

/**
 * 홈 오른쪽 위 가장자리에 붙어 있는 "직전 게임" 손잡이 탭.
 * 누르거나 홈을 왼쪽으로 밀면 직전 게임 결과가 오른쪽에서 들어온다.
 * 아직 열어 볼 수 있는 질문이 있으면 금색 점이 깜빡이고, 가끔 왼쪽으로 살짝 당겨져 밀 수 있다는 걸 알려준다.
 */
export function LastGameTab({ onPress, dot }: { onPress: () => void; dot: boolean }) {
  const reduce = useReduceMotion();
  const x = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) return;
    const nudge = Animated.loop(
      Animated.sequence([
        Animated.delay(2800),
        Animated.timing(x, { toValue: -8, duration: 240, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE }),
        Animated.spring(x, { toValue: 0, friction: 4, tension: 120, useNativeDriver: NATIVE }),
      ]),
    );
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
        Animated.timing(glow, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
      ]),
    );
    nudge.start();
    pulse.start();
    return () => {
      nudge.stop();
      pulse.stop();
    };
  }, [reduce, x, glow]);

  return (
    <Animated.View style={[s.wrap, { transform: [{ translateX: x }] }]}>
      <Pressable
        testID="last-game"
        accessibilityRole="button"
        accessibilityLabel={COPY.lastGameButton}
        accessibilityHint={COPY.lastGameTabHint}
        onPress={onPress}
        hitSlop={{ top: 10, bottom: 10, left: 10 }}
        style={({ pressed }) => [s.tab, pressed && { transform: [{ scale: 0.95 }] }]}
      >
        <Text style={s.chev}>‹</Text>
        <MaskIcon width={26} />
        <View>
          <Text style={s.title}>{COPY.lastGameTab}</Text>
          <Text style={s.hint}>{COPY.lastGameTabHint}</Text>
        </View>
        {dot && (
          <Animated.View
            testID="last-game-dot"
            style={[s.dot, { opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [1, 0.45] }) }]}
          />
        )}
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', right: 0, top: 12, zIndex: 20 },
  tab: {
    flexDirection: 'row', alignItems: 'center', gap: 7, height: 48, paddingLeft: 10, paddingRight: 14,
    backgroundColor: C.card, borderColor: C.goldDark, borderWidth: 2, borderRightWidth: 0,
    borderTopLeftRadius: 24, borderBottomLeftRadius: 24,
    shadowColor: C.gold, shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 0 }, elevation: 6,
  },
  chev: { color: C.gold, fontSize: 22, fontWeight: '900', marginTop: -3 },
  title: { color: C.gold, fontSize: 13, fontWeight: '900' },
  hint: { color: C.sub, fontSize: 10, fontWeight: '700', marginTop: 1 },
  dot: {
    position: 'absolute', top: -3, left: 6, width: 11, height: 11, borderRadius: 6,
    backgroundColor: C.gold, borderWidth: 2, borderColor: C.bg,
  },
});
