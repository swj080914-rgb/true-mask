import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { C } from './ui';

/** 게임 설명과 실제 게임이 함께 쓰는 효과 (튀어 오르기, 반짝이 터짐) */

const NATIVE = Platform.OS !== 'web';

/** 값이 바뀔 때마다 0 → 1 로 튀어 오르는 애니메이션 값 */
export function usePop(trigger: unknown, opts: { friction?: number; tension?: number } = {}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    v.setValue(0);
    Animated.spring(v, { toValue: 1, friction: opts.friction ?? 4, tension: opts.tension ?? 140, useNativeDriver: NATIVE }).start();
  }, [trigger, v, opts.friction, opts.tension]);
  return v;
}

/** 금색 반짝이가 사방으로 터진다 (trigger 가 바뀔 때마다) */
export function Burst({ trigger, radius = 90 }: { trigger: unknown; radius?: number }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
  }, [trigger, v]);
  return (
    <View pointerEvents="none" style={s.burst}>
      {Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2;
        const r = radius * (i % 2 ? 0.75 : 1);
        return (
          <Animated.Text
            key={i}
            style={[
              s.spark,
              i % 3 === 0 && { color: C.yes },
              {
                opacity: v.interpolate({ inputRange: [0, 0.15, 0.7, 1], outputRange: [0, 1, 1, 0] }),
                transform: [
                  { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(a) * r] }) },
                  { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(a) * r] }) },
                  { scale: v.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.2, 1.3, 0.6] }) },
                ],
              },
            ]}
          >
            ✦
          </Animated.Text>
        );
      })}
    </View>
  );
}


const s = StyleSheet.create({
  burst: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  spark: { position: 'absolute', color: C.gold, fontSize: 18 },
});
