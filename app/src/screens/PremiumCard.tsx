import { StyleSheet, Text, View } from 'react-native';
import type { RoomState } from '../protocol';
import { C } from '../ui';
import { COPY } from '../copy';
import { GoldMask } from '../GoldMask';
import { MaskIcon } from '../Mascot';

/**
 * 내가 이번 판을 전부 보고 있으면 나에게만 작은 표시를 보여준다 (혼성 게임 중·최종 결과).
 * - GOLD MASK: 금색 배지
 * - 1회권: "이번 판 전부 보는 중 · 나만"
 * 다른 사람 화면에는 아무것도 나오지 않는다 (서버도 다른 사람의 결제 여부를 보내지 않는다).
 */
export function PremiumCard({ state }: { state: RoomState }) {
  if (state.phase === 'lobby' || state.mode !== 'mixed' || !state.myPass) return null;
  if (state.myPass === 'lifetime') return <GoldMask testID="my-gold-mask" size="sm" on />;
  return (
    <View style={s.wrap}>
      <View testID="my-one-game" style={s.badge}>
        <MaskIcon width={24} />
        <Text style={s.badgeText}>{COPY.myOneGame}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center' },
  badge: {
    flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 2, borderColor: C.goldDark, borderRadius: 999,
    paddingHorizontal: 14, paddingVertical: 6,
  },
  badgeText: { color: C.gold, fontSize: 13, fontWeight: '900' },
});
