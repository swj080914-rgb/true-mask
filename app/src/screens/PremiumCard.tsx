import { StyleSheet, Text, View } from 'react-native';
import type { RoomState } from '../protocol';
import { C } from '../ui';
import { COPY } from '../copy';

/**
 * 최종 결과에서 GOLD MASK를 가진 사람에게만 "GOLD MASK 사용 중" 표시.
 * 다른 사람 화면에는 아무것도 나오지 않는다 (서버도 다른 사람의 결제 여부를 보내지 않는다).
 */
export function PremiumCard({ state }: { state: RoomState }) {
  if (state.myPass !== 'lifetime') return null;
  return (
    <View style={s.wrap}>
      <Text testID="my-gold-mask" style={s.badge}>👑 {COPY.myLifetime}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center' },
  badge: {
    color: C.gold, fontSize: 14, fontWeight: '900', borderWidth: 2, borderColor: C.goldDark, borderRadius: 999,
    paddingHorizontal: 16, paddingVertical: 7, overflow: 'hidden',
  },
});
