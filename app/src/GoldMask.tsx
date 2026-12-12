import { Image, Pressable } from 'react-native';

const ON_IMG = require('../assets/gold-mask.png');
const OFF_IMG = require('../assets/gold-mask-off.png'); // 같은 그림을 회색으로
const ICON_IMG = require('../assets/gold-mask-icon.png'); // 왕관 쓴 가면만
const BADGE_RATIO = 632 / 464; // gold-mask.png 가로 / 세로
const ICON_RATIO = 308 / 230; // gold-mask-icon.png 가로 / 세로

/**
 * GOLD MASK 배지: 왕관 쓴 금색 가면 + "GOLD MASK" 글자, 금색 테두리 (그림 한 장).
 * on 이면 금색, 아니면 회색. onPress 가 있으면 버튼으로 동작한다.
 */
export function GoldMask({ on, size = 'lg', onPress, testID }: {
  on: boolean;
  size?: 'lg' | 'sm';
  onPress?: () => void;
  testID?: string;
}) {
  const w = size === 'lg' ? 200 : 120;
  return (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? 'button' : 'image'}
      accessibilityState={{ checked: on }}
      accessibilityLabel={on ? 'GOLD MASK 켜짐' : 'GOLD MASK 꺼짐'}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [{ alignSelf: 'center' }, pressed && { transform: [{ scale: 0.95 }] }]}
    >
      <Image source={on ? ON_IMG : OFF_IMG} style={{ width: w, height: w / BADGE_RATIO }} resizeMode="contain" />
    </Pressable>
  );
}

/** 글자 옆에 넣는 작은 금색 GOLD MASK 그림 (왕관 쓴 금색 가면) */
export function GoldMaskIcon({ width = 34, off }: { width?: number; off?: boolean }) {
  return (
    <Image
      source={ICON_IMG}
      style={[{ width, height: width / ICON_RATIO }, off && { opacity: 0.4 }]}
      resizeMode="contain"
    />
  );
}
