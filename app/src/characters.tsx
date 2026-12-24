import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg';
import { MASK_PATH } from './mascotArt';

/**
 * 트루 마스크 캐릭터
 * - male / female: 성별 선택·모드 그림에만 쓴다. 마스코트와 같은 모양의 가면 (파랑 + 나비넥타이 / 분홍 + 리본)
 * - anon: 후드를 쓴 얼굴 없는 사람. 대기실에서는 사람마다 색이 다르고,
 *   게임이 시작되면 모두 같은 색이 되어 누가 누군지 알 수 없게 된다.
 * - Crown: 방장 표시
 */

const INK = '#1B1037';
const GOLD = '#FFC83D';

/** 두 색을 섞는다 (t 가 0이면 a, 1이면 b) */
function mix(a: string, b: string, t: number) {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const y = rgb(b);
  return '#' + rgb(a).map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
const dark = (c: string, t: number) => mix(c, INK, t);
const lite = (c: string, t: number) => mix(c, '#ffffff', t);

const line = { stroke: INK, strokeWidth: 4, strokeLinejoin: 'round' } as const;

/** 가면의 오른쪽 절반 (MASK_PATH 를 가운데에서 자른 모양) */
const MASK_RIGHT = 'M512 392 C536 392 562 364 619 352 C724 330 834 370 834 500 C834 616 754 668 662 656 C600 648 562 604 512 604 Z';

/** 마스코트 가면을 색만 바꿔서 (너비 94). right 를 주면 오른쪽 절반은 그 색 */
function TintedMask({ color, right, y, shade, blush }: { color: string; right?: string; y: number; shade: string; blush: string }) {
  const k = 94 / 644;
  const at = (cy: number) => `translate(50 ${cy}) scale(${k} ${k * 1.2}) translate(-512 -500)`;
  const edge = { stroke: INK, strokeWidth: 4 / k, strokeLinejoin: 'round' } as const;
  const eye = (x: number) => `M${x - 11.7} ${y + 5.3} Q${x} ${y - 13.6} ${x + 11.7} ${y + 5.3} Q${x} ${y - 2} ${x - 11.7} ${y + 5.3} Z`;
  return (
    <G>
      <Path d={MASK_PATH} transform={at(y + 5)} fill={INK} {...edge} />
      <Path d={MASK_PATH} transform={at(y)} fill={shade} />
      <Path d={MASK_PATH} transform={`${at(y)} translate(512 340) scale(0.985 0.93) translate(-512 -340)`} fill={color} />
      {right && <Path d={MASK_RIGHT} transform={at(y)} fill={right} />}
      <Path d={MASK_PATH} transform={at(y)} fill="none" {...edge} />
      {[29.6, 70.4].map((x, i) => (
        <G key={x}>
          <Ellipse cx={x + (i ? 2 : -2)} cy={y + 13.6} rx={6.8} ry={3.2} fill={blush} opacity={0.85} />
          <Path d={eye(x)} fill="#fff" stroke="#fff" strokeWidth={1.5} strokeLinejoin="round" />
        </G>
      ))}
    </G>
  );
}

function Male({ color }: { color: string }) {
  return (
    <G>
      <Path
        d="M50 82 L30 71 C27 69 24 71 24 75 V91 C24 95 27 97 30 95 L50 84 L70 95 C73 97 76 95 76 91 V75 C76 71 73 69 70 71 Z"
        fill={dark(color, 0.1)}
        {...line}
      />
      <Circle cx={50} cy={83} r={6.5} fill={lite(color, 0.4)} {...line} />
      <TintedMask color={color} y={41} shade={dark(color, 0.3)} blush={lite(color, 0.5)} />
    </G>
  );
}

function Female({ color }: { color: string }) {
  return (
    <G>
      <TintedMask color={color} y={54} shade={dark(color, 0.24)} blush="#fff" />
      <Path d="M50 21 C40 7 23 7 24 20 C25 33 40 33 50 24 Z" fill={GOLD} {...line} />
      <Path d="M50 21 C60 7 77 7 76 20 C75 33 60 33 50 24 Z" fill={GOLD} {...line} />
      <Ellipse cx={50} cy={22} rx={6} ry={7} fill={lite(GOLD, 0.4)} {...line} />
    </G>
  );
}

function Anon({ color }: { color: string }) {
  const shade = dark(color, 0.26);
  return (
    <G>
      <Path d="M10 116 C10 85 29 72 50 72 C71 72 90 85 90 116 Z" fill={color} />
      <Path d="M56 72.3 C75 75 90 88 90 116 H83 C83 90 72 77 56 72.3 Z" fill={shade} />
      <Path d="M50 7 C28 7 18 24 18 43 C18 56 24 65 31 70 H69 C76 65 82 56 82 43 C82 24 72 7 50 7 Z" fill={color} />
      <Path d="M56 7.4 C74 10 82 26 82 43 C82 56 76 65 69 70 H31 L27.6 67 H62 C69 62 75 53 75 40 C75 24 69 12 56 7.4 Z" fill={shade} />
      <Ellipse cx={50} cy={43} rx={22.5} ry={23} fill={dark(color, 0.42)} />
      <Ellipse cx={50} cy={45} rx={19} ry={19.5} fill="#fff" />
      <Path d="M33.7 35 A19 19.5 0 0 1 66.3 35 C58 31 42 31 33.7 35 Z" fill="#CFC2FA" />
      <Path d="M41 76 V84 M59 76 V84" stroke="#fff" strokeWidth={3.2} strokeLinecap="round" />
      <Ellipse cx={41} cy={86} rx={3} ry={3.4} fill="#fff" />
      <Ellipse cx={59} cy={86} rx={3} ry={3.4} fill="#fff" />
    </G>
  );
}

export type CharacterKind = 'male' | 'female' | 'anon';

/** anon 은 동그란 배지 안에, male / female 은 배지 없이 가면만 그린다 (bg · ring 은 anon 에만 쓴다) */
export function Character({
  kind, color, size = 56, bg = '#160F30', ring, dim,
}: {
  kind: CharacterKind;
  color: string;
  size?: number;
  bg?: string;
  ring?: string;
  dim?: boolean;
}) {
  const anon = kind === 'anon';
  return (
    <View
      style={[
        { width: size, height: size, opacity: dim ? 0.4 : 1 },
        anon && { borderRadius: size / 2, overflow: 'hidden', backgroundColor: bg },
      ]}
    >
      <Svg width="100%" height="100%" viewBox="0 0 100 100">
        {kind === 'male' ? <Male color={color} /> : kind === 'female' ? <Female color={color} /> : <Anon color={color} />}
        {anon && ring && <Circle cx={50} cy={50} r={47.5} fill="none" stroke={ring} strokeWidth={5} />}
      </Svg>
    </View>
  );
}

/** 질문 종류 표시: 가면 하나를 왼쪽·오른쪽 색으로 (혼성은 반반, 동성은 한 색) */
export function DuoMask({ left, right, width = 34 }: { left: string; right: string; width?: number }) {
  return (
    <Svg width={width} height={width * 0.66} viewBox="0 0 100 66">
      <TintedMask color={left} right={right} y={30} shade={left} blush="#fff" />
    </Svg>
  );
}

/** 결과에서 사람 수를 세는 작은 후드 (배지 없이). on 이면 "예"의 초록 */
export function HoodMark({ on, size }: { on: boolean; size: number }) {
  const c = on ? '#22D39B' : '#4B3D8C';
  return (
    <Svg width={size} height={(size * 95) / 72} viewBox="14 5 72 95" opacity={on ? 1 : 0.55}>
      <Path d="M16 100 C16 82 31 71 50 71 C69 71 84 82 84 100 Z" fill={c} />
      <Path d="M50 7 C28 7 18 24 18 43 C18 56 24 65 31 70 H69 C76 65 82 56 82 43 C82 24 72 7 50 7 Z" fill={c} />
      <Path d="M56 7.4 C74 10 82 26 82 43 C82 56 76 65 69 70 H31 L27.6 67 H62 C69 62 75 53 75 40 C75 24 69 12 56 7.4 Z" fill={dark(c, 0.26)} />
      <Ellipse cx={50} cy={43} rx={22.5} ry={23} fill={dark(c, 0.42)} />
      <Ellipse cx={50} cy={45} rx={19} ry={19.5} fill={on ? '#fff' : '#8D80BF'} />
    </Svg>
  );
}

/** 방장 왕관. 마스코트처럼 진한 테두리에 아래가 도톰하다 */
export function Crown({ width = 32 }: { width?: number }) {
  const body = 'M10 43 L5 17 L20 27 L32 9 L44 27 L59 17 L54 43 C42 47 22 47 10 43 Z';
  const edge = { stroke: INK, strokeWidth: 5, strokeLinejoin: 'round' } as const;
  return (
    <Svg width={width} height={(width * 54) / 64} viewBox="0 0 64 54">
      <Path d={body} transform="translate(0 4)" fill={INK} {...edge} />
      {[[6, 15], [32, 7], [58, 15]].map(([x, y]) => <Circle key={x} cx={x} cy={y} r={4} fill={GOLD} {...edge} />)}
      <Path d={body} fill={GOLD} {...edge} />
      <Path d="M8.8 36 C22 40 42 40 55.2 36 L54 43 C42 47 22 47 10 43 Z" fill="#E09A12" />
      <Path d="M11 24 L20 30 L29 17" fill="none" stroke="#FFE9A8" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
      {[[6, 15], [32, 7], [58, 15]].map(([x, y]) => <Circle key={x} cx={x} cy={y} r={4} fill="#FFE08A" />)}
      <Ellipse cx={32} cy={32} rx={4.6} ry={5.2} fill="#7C4DFF" stroke={INK} strokeWidth={2.4} />
    </Svg>
  );
}
