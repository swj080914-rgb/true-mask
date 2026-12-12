import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Game } from '../useGame';
import { C } from '../ui';
import { COPY } from '../copy';
import { GoldMaskIcon } from '../GoldMask';

/**
 * 최종 결과에서 GOLD MASK를 가진 사람에게만 "GOLD MASK 사용 중" 표시 + 켜기/끄기.
 * 다른 사람 화면에는 아무것도 나오지 않는다 (서버도 다른 사람의 결제 여부를 보내지 않는다).
 */
export function PremiumCard({ game }: { game: Game }) {
  if (!game.lifetime) return null;
  const on = game.lifetimeOn;
  return (
    <View style={s.wrap}>
      <Pressable
        testID="my-gold-mask"
        accessibilityRole="switch"
        accessibilityState={{ checked: on }}
        onPress={() => game.setLifetimeOn(!on)}
        style={({ pressed }) => [s.badge, !on && s.badgeOff, pressed && { opacity: 0.7 }]}
      >
        <GoldMaskIcon width={30} off={!on} />
        <Text style={[s.badgeText, !on && s.textOff]}>{on ? COPY.myLifetime : COPY.myLifetimeOff}</Text>
        <Text style={[s.action, !on && s.actionOn]}>{on ? COPY.lifetimeTurnOff : COPY.lifetimeTurnOn}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center' },
  badge: {
    flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 2, borderColor: C.goldDark, borderRadius: 999,
    paddingHorizontal: 16, paddingVertical: 6,
  },
  badgeOff: { borderColor: C.cardBorder },
  badgeText: { color: C.gold, fontSize: 14, fontWeight: '900' },
  textOff: { color: C.sub },
  action: { color: C.sub, fontSize: 12, fontWeight: '800', marginLeft: 4, textDecorationLine: 'underline' },
  actionOn: { color: C.gold },
});
