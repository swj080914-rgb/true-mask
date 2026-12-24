import { useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { C } from './ui';
import { HoodMark } from './characters';
import { usePop } from './fx';

/** 게임 화면과 게임 설명이 함께 쓰는 투표 버튼, 결과 후드 */

const EDGE = 6; // 아래 두께
// 높이 104 기준 치수. 작게 그릴 때는 같은 비율로 줄인다
const SLANT = 26; // 경계선이 위에서 아래로 왼쪽으로 기운 만큼
const GAP = 6; // 두 버튼 사이의 틈
const RADIUS = 26;

type Side = 'yes' | 'no';
/**
 * 글자는 폰마다 굵기가 달라지지 않게 그림(Noto Sans KR Black, OFL)으로 넣는다.
 * 1000 이 글자 크기 한 칸이고 y 0 이 글자 밑선, width 는 글자 폭.
 */
const LOOK = {
  yes: {
    title: '예', bg: C.yes, edge: C.yesDark, fg: '#03251A', width: 920,
    glyph: 'M407 -648H549V-519H407ZM407 -355H549V-226H407ZM693 -844H846V94H693ZM504 -832H654V55H504ZM246 -785Q309 -785 356 -743Q402 -701 427 -623Q452 -545 452 -436Q452 -327 427 -248Q402 -170 356 -128Q309 -87 246 -87Q184 -87 138 -128Q91 -170 66 -248Q41 -327 41 -436Q41 -545 66 -623Q91 -701 138 -743Q184 -785 246 -785ZM246 -632Q226 -632 212 -612Q199 -592 192 -549Q185 -506 185 -436Q185 -367 192 -324Q199 -280 212 -260Q226 -240 246 -240Q267 -240 280 -260Q294 -280 301 -324Q308 -367 308 -436Q308 -506 301 -549Q294 -592 280 -612Q267 -632 246 -632Z',
  },
  no: {
    title: '아니오', bg: C.no, edge: C.noDark, fg: '#2B0610', width: 2760,
    glyph: 'M288 -783Q361 -783 418 -742Q474 -700 507 -624Q540 -548 540 -444Q540 -339 507 -262Q474 -186 418 -144Q361 -103 288 -103Q215 -103 158 -144Q101 -186 68 -262Q35 -339 35 -444Q35 -548 68 -624Q101 -700 158 -742Q215 -783 288 -783ZM288 -636Q259 -636 237 -616Q215 -595 203 -552Q191 -510 191 -444Q191 -378 203 -335Q215 -292 237 -271Q259 -250 288 -250Q317 -250 339 -271Q361 -292 373 -335Q385 -378 385 -444Q385 -510 373 -552Q361 -595 339 -616Q317 -636 288 -636ZM616 -843H778V95H616ZM743 -501H904V-369H743ZM1587 -844H1748V94H1587ZM999 -756H1160V-172H999ZM999 -267H1086Q1187 -267 1300 -276Q1412 -284 1527 -306L1544 -173Q1425 -148 1308 -140Q1191 -131 1086 -131H999ZM2219 -317H2380V-114H2219ZM2300 -803Q2401 -803 2482 -770Q2562 -737 2609 -678Q2656 -618 2656 -538Q2656 -457 2609 -397Q2562 -337 2482 -304Q2401 -271 2300 -271Q2199 -271 2118 -304Q2038 -337 1991 -397Q1944 -457 1944 -538Q1944 -618 1991 -678Q2038 -737 2118 -770Q2199 -803 2300 -803ZM2300 -676Q2241 -676 2197 -660Q2153 -644 2128 -614Q2104 -583 2104 -538Q2104 -493 2128 -462Q2153 -431 2197 -415Q2241 -399 2300 -399Q2359 -399 2403 -415Q2447 -431 2472 -462Q2496 -493 2496 -538Q2496 -583 2472 -614Q2447 -644 2403 -660Q2359 -676 2300 -676ZM1876 -138H2725V-8H1876Z',
  },
};
const MIDDLE = 436; // 글자 밑선에서 글자 가운데까지

/** 한쪽 모양. 바깥 모서리는 둥글고 안쪽은 비스듬하다. 경계선은 두께까지 한 줄로 이어진다 (full = 두께를 더한 전체 높이) */
function shape(side: Side, w: number, h: number, full: number) {
  const k = full / 104;
  const m = w / 2;
  const at = (y: number) => (SLANT * k * y) / full;
  const r = RADIUS * Math.max(k, 0.7);
  const rb = h < full ? r - EDGE : r; // 아래 모서리는 두께만큼 납작하다
  if (side === 'yes') return `M${r} 0 H${m} L${m - at(h)} ${h} H${r} A${r} ${rb} 0 0 1 0 ${h - rb} V${r} A${r} ${r} 0 0 1 ${r} 0 Z`;
  const n = m + GAP * k;
  return `M${n} 0 H${w - r} A${r} ${r} 0 0 1 ${w} ${r} V${h - rb} A${r} ${rb} 0 0 1 ${w - r} ${h} H${n - at(h)} Z`;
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
  const k = height / 104;
  // 누를 수 있는 곳: 경계선이 지나는 띠의 왼쪽과 오른쪽
  const area = { yes: { left: 0, right: w / 2 - SLANT * k }, no: { left: w / 2 + GAP * k, right: w } };
  const zoom = fontSize / 1000;
  return (
    <View style={{ height, alignSelf: 'stretch' }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && (
        <Svg width={w} height={height} style={StyleSheet.absoluteFill}>
          {(['yes', 'no'] as const).map((side) => {
            const { bg, edge, fg, glyph, width } = LOOK[side];
            const y = pressed === side ? EDGE - 1 : 0;
            const x = (area[side].left + area[side].right) / 2 + (side === 'yes' ? 4 : -4) * k - (width * zoom) / 2;
            return (
              <G key={side}>
                <Path d={shape(side, w, height, height)} fill={y ? 'none' : edge} />
                {y > 0 && <Path d={shape(side, w, face, height)} transform={`translate(0 ${EDGE})`} fill={edge} />}
                <Path d={shape(side, w, face, height)} transform={`translate(0 ${y})`} fill={bg} />
                <Path d={glyph} transform={`translate(${x} ${face / 2 + y + MIDDLE * zoom}) scale(${zoom})`} fill={fg} />
              </G>
            );
          })}
        </Svg>
      )}
      {w > 0 &&
        (['yes', 'no'] as const).map((side) => (
          <Pressable
            key={side}
            testID={onVote && `vote-${side}`}
            accessibilityRole={onVote ? 'button' : undefined}
            accessibilityLabel={LOOK[side].title}
            disabled={!onVote}
            onPressIn={() => setHeld(side)}
            onPressOut={() => setHeld(null)}
            onPress={() => onVote?.(side === 'yes')}
            style={{ position: 'absolute', top: 0, bottom: 0, left: area[side].left, width: area[side].right - area[side].left }}
          />
        ))}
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
