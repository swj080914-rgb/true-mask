import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Game } from '../useGame';
import { C } from '../ui';
import { COPY } from '../copy';
import { GoldMaskHint, GoldMaskIcon, useGoldMaskToggle } from '../GoldMask';

/**
 * 최종 결과에서 GOLD MASK를 가진 사람에게만 보이는 바. 켜지면 금색, 꺼지면 회색.
 * 바를 누르면 확인창이 뜨고, 거기서 켜고 끈다.
 * 다른 사람 화면에는 아무것도 나오지 않는다 (서버도 다른 사람의 결제 여부를 보내지 않는다).
 */
export function PremiumCard({ game }: { game: Game }) {
  const toggle = useGoldMaskToggle(game);
  if (!game.lifetime) return null;
  const on = game.lifetimeOn;
  return (
    <View style={s.wrap}>
      <Pressable
        testID="my-gold-mask"
        accessibilityRole="switch"
        accessibilityState={{ checked: on }}
        onPress={toggle.ask}
        style={({ pressed }) => [s.badge, on ? s.badgeOn : s.badgeOff, pressed && { transform: [{ scale: 0.96 }] }]}
      >
        <GoldMaskIcon width={30} off={!on} />
        <Text style={[s.badgeText, !on && s.textOff]}>{on ? COPY.myLifetime : COPY.myLifetimeOff}</Text>
      </Pressable>
      <GoldMaskHint on={on} />
      {toggle.ui}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center' },
  badge: {
    flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 2, borderRadius: 999,
    paddingHorizontal: 18, paddingVertical: 7,
  },
  badgeOn: { borderColor: C.gold, backgroundColor: '#3A2A12' },
  badgeOff: { borderColor: C.cardBorder, backgroundColor: C.inset },
  badgeText: { color: C.gold, fontSize: 14, fontWeight: '900' },
  textOff: { color: C.sub },
});
