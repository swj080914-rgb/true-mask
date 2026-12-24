import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import { C, DISPLAY_FONT } from './ui';
import { DuoMask } from './characters';

/** "예"에 남녀가 둘 다 있는지 보여주는 슬롯머신 (최종 결과와 게임 설명이 함께 쓴다) */

const NATIVE = Platform.OS !== 'web';
const ONE = '#9A7BFF'; // 한쪽 성별뿐: 어느 쪽인지 모르게 파랑도 분홍도 아닌 색
const STOP_MS = [1100, 1800]; // 칸마다 멈추는 시간
// 돌아갈 때 지나가는 그림. 답과 상관없이 늘 같다. 맨 끝이 처음에 보이는 "?"
const PASS = [C.male, C.female, '?', C.male, C.female, '?', C.male, C.female, '?'];

export type SlotAnswer = 'both' | 'one';

/** answer 가 없으면 "?" 두 개로 멈춰 있다. spin 이면 돌다가 왼쪽부터 멈추고, 다 멈추면 onStop */
export function Slot({ answer, spin, onStop, scale = 1 }: { answer?: SlotAnswer; spin?: boolean; onStop?: () => void; scale?: number }) {
  const w = 62 * scale;
  const h = 46 * scale;
  const reels = useRef(STOP_MS.map(() => new Animated.Value(0))).current; // 0 처음, 1 멈춤
  const stop = useRef(onStop);
  stop.current = onStop;

  useEffect(() => {
    if (!answer || !spin) return;
    let alive = true;
    const run = Animated.parallel(
      reels.map((v, i) => Animated.timing(v, { toValue: 1, duration: STOP_MS[i], easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE })),
    );
    reels.forEach((v) => v.setValue(0));
    run.start(({ finished }) => finished && alive && stop.current?.());
    // 움직임 줄이기를 켠 폰에서는 돌리지 않고 바로 답
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => {
        if (!alive || !reduce) return;
        run.stop();
        reels.forEach((v) => v.setValue(1));
        stop.current?.();
      })
      .catch(() => {});
    return () => {
      alive = false;
      run.stop();
    };
  }, [answer, spin, reels]);

  const colors = answer === 'both' ? [C.male, C.female] : [ONE, ONE];
  const cell = (what: string, key: number) => (
    <View key={key} style={[s.cell, { height: h }]}>
      {what === '?' ? (
        <Text style={[s.q, { fontSize: 32 * scale, lineHeight: 38 * scale }]}>?</Text>
      ) : (
        <DuoMask left={what} right={what} width={46 * scale} />
      )}
    </View>
  );
  return (
    <View aria-hidden style={[s.frame, { gap: 7 * scale, padding: 7 * scale }]}>
      {reels.map((v, i) => (
        <View key={i} style={[s.window, { width: w, height: h }]}>
          {answer && spin ? (
            <Animated.View style={{ transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-h * PASS.length, 0] }) }] }}>
              {[colors[i], ...PASS].map(cell)}
            </Animated.View>
          ) : (
            cell(answer ? colors[i] : '?', 0)
          )}
        </View>
      ))}
    </View>
  );
}

/** 슬롯이 다 멈췄는지. 멈추기 전에는 답 글자를 보여주지 않는다 */
export function useSlotStop(spin: boolean) {
  const [stopped, setStopped] = useState(!spin);
  return { stopped, onStop: () => setStopped(true) };
}

const s = StyleSheet.create({
  frame: { flexDirection: 'row', alignSelf: 'center', backgroundColor: C.goldDark, borderWidth: 3, borderColor: C.gold, borderRadius: 16 },
  window: { backgroundColor: '#fff', borderRadius: 9, overflow: 'hidden' },
  cell: { alignItems: 'center', justifyContent: 'center' },
  q: { fontFamily: DISPLAY_FONT, color: C.accent },
});
