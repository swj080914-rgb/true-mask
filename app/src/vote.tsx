import { useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { C } from './ui';
import { HoodMark } from './characters';
import { usePop } from './fx';

/** 게임 화면과 게임 설명이 함께 쓰는 투표 버튼, 결과 후드 */

const EDGE = 6; // 아래 두께
const SLANT = 11; // 경계선이 가운데에서 좌우로 기운 만큼
const GAP = 2.5; // 가운데에서 버튼까지의 틈 (양쪽)

type Side = 'yes' | 'no';
const LOOK = {
  yes: { title: '예', bg: C.yes, edge: C.yesDark, fg: '#03251A' },
  no: { title: '아니오', bg: C.no, edge: C.noDark, fg: '#2B0610' },
};

/** 한쪽 모양. 바깥 모서리는 둥글고 안쪽은 비스듬하다 */
function shape(side: Side, w: number, h: number, r: number) {
  const m = w / 2;
  return side === 'yes'
    ? `M${r} 0 H${m - GAP + SLANT} L${m - GAP - SLANT} ${h} H${r} Q0 ${h} 0 ${h - r} V${r} Q0 0 ${r} 0 Z`
    : `M${m + GAP + SLANT} 0 H${w - r} Q${w} 0 ${w} ${r} V${h - r} Q${w} ${h} ${w - r} ${h} H${m + GAP - SLANT} Z`;
}

/**
 * 비스듬히 맞붙은 예 / 아니오 버튼.
 * 투표는 바꿀 수 없으므로, 경계선이 지나가는 가운데 띠는 눌러도 아무 일도 없게 비워 둔다.
 * onVote 가 없으면 누를 수 없는 그림이고, down 으로 눌린 모습을 정한다 (게임 설명).
 */
export function VoteButtons({ onVote, down, height = 104, fontSize = 28 }: {
  onVote?: (yes: boolean) => void;
  down?: Side | null;
  height?: number;
  fontSize?: number;
}) {
  const [w, setW] = useState(0);
  const [held, setHeld] = useState<Side | null>(null);
  const pressed = onVote ? held : down;
  const face = height - EDGE;
  return (
    <View style={{ height, alignSelf: 'stretch' }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && (
        <Svg width={w} height={height} style={StyleSheet.absoluteFill}>
          {(['yes', 'no'] as const).map((side) => (
            <Path key={side} d={shape(side, w, face, 26)} transform={`translate(0 ${EDGE})`} fill={LOOK[side].edge} />
          ))}
          {(['yes', 'no'] as const).map((side) => (
            <Path key={side} d={shape(side, w, face, 26)} transform={`translate(0 ${pressed === side ? EDGE - 1 : 0})`} fill={LOOK[side].bg} />
          ))}
        </Svg>
      )}
      <View style={s.row}>
        {(['yes', 'no'] as const).map((side) => (
          <Pressable
            key={side}
            testID={onVote && `vote-${side}`}
            accessibilityRole={onVote ? 'button' : undefined}
            disabled={!onVote}
            onPressIn={() => setHeld(side)}
            onPressOut={() => setHeld(null)}
            onPress={() => onVote?.(side === 'yes')}
            style={[s.half, { paddingBottom: EDGE }]}
          >
            <Text style={{ color: LOOK[side].fg, fontSize, fontWeight: '900', transform: [{ translateY: pressed === side ? EDGE - 1 : 0 }] }}>
              {LOOK[side].title}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** "예"라고 답한 수만큼 왼쪽부터 초록 불이 켜지는 후드. 자리는 사람과 상관없다 */
export function HoodCount({ yes, total, size = 36, gap = 5, align = 'center', still }: {
  yes: number;
  total: number;
  size?: number;
  gap?: number;
  align?: 'center' | 'flex-end';
  /** 켜질 때 튀어 오르지 않게 (이미 공개된 결과) */
  still?: boolean;
}) {
  const perRow = total <= 6 ? total : Math.ceil(total / 2); // 7명부터는 두 줄로 고르게
  return (
    <View
      testID="hood-count"
      aria-hidden
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap, justifyContent: align, width: perRow * (size + gap) - gap }}
    >
      {Array.from({ length: total }, (_, i) => (still ? <HoodMark key={i} on={i < yes} size={size} /> : <Hood key={i} on={i < yes} size={size} />))}
    </View>
  );
}

function Hood({ on, size }: { on: boolean; size: number }) {
  const pop = usePop(on);
  return (
    <Animated.View style={on && { transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }}>
      <HoodMark on={on} size={size} />
    </Animated.View>
  );
}

const s = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row', justifyContent: 'space-between', gap: (GAP + SLANT) * 2 },
  half: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
