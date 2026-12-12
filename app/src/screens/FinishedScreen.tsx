import { StyleSheet, Text, View } from 'react-native';
import type { Game } from '../useGame';
import type { RoomState } from '../protocol';
import { Button, C, Card, DISPLAY_FONT } from '../ui';
import { ResultView } from './GameScreen';
import { PremiumCard } from './PremiumCard';
import { GenderLine, usePeekFlow } from './GenderPeek';
import { Mascot, MaskIcon } from '../Mascot';
import { COPY } from '../copy';

export function FinishedScreen({ game, state, isHost }: { game: Game; state: RoomState; isHost: boolean }) {
  const peek = usePeekFlow(game, state);
  // GOLD MASK를 가졌는데 꺼 둔 사람에게는 사라고 하지 않는다 (켜기만 하면 되므로)
  const ownerOff = game.lifetime && !game.lifetimeOn;
  const open = state.purchase === 'open' && !ownerOff;
  const blocked = state.purchase === 'blocked' && !ownerOff;

  return (
    <View style={s.wrap}>
      <View style={s.logo}><Mascot width={120} /></View>
      <Text style={s.title}>MASK OFF</Text>
      <Text style={s.kr}>가면을 벗을 시간</Text>
      <View style={s.quote}>
        <Text style={s.quoteTop}>누가 “예”라고 했을지는</Text>
        <Text style={s.quoteMain}>각자의 상상에 맡길게요 🤫</Text>
      </View>

      {(open || blocked) && (
        <Card style={s.guideCard}>
          <Text testID="pick-guide" style={[s.guide, blocked && { color: C.sub }]}>
            {blocked ? (game.lifetime ? COPY.blockedOwner : COPY.blocked) : COPY.finishedGuide}
          </Text>
          {open && (
            <Button testID="open-all" kind="gold" title={COPY.finishedAllButton} icon={<MaskIcon width={30} />} onPress={() => peek.open(-1)} style={s.rowBtn} textStyle={s.rowBtnText} />
          )}
        </Card>
      )}
      <PremiumCard game={game} />

      {state.history.map((r, i) => (
        <ResultView key={i} result={r} compact action={<GenderLine testID={`lock-${i}`} result={r} onPeek={ownerOff ? undefined : () => peek.open(i)} />} />
      ))}

      {peek.ui}

      {isHost ? (
        <Button testID="restart" title="새 질문으로 한 판 더" onPress={game.restart} />
      ) : (
        <Text style={s.sub}>방장이 다음 판을 시작할 수 있어요.</Text>
      )}
      <Button title="방 나가기" kind="ghost" onPress={game.leave} />
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 14 },
  logo: { alignItems: 'center', marginTop: 8 },
  title: {
    fontFamily: DISPLAY_FONT, color: C.gold, fontSize: 46, textAlign: 'center', letterSpacing: 1.5,
    textShadowColor: C.accentDark, textShadowOffset: { width: 0, height: 4 }, textShadowRadius: 0,
  },
  kr: { color: C.text, fontSize: 20, fontWeight: '900', textAlign: 'center', marginTop: -6 },
  quote: {
    alignItems: 'center', paddingVertical: 16, paddingHorizontal: 12, marginVertical: 4,
    borderTopWidth: 2, borderBottomWidth: 2, borderColor: C.accentDim,
  },
  quoteTop: { color: C.sub, fontSize: 16, fontWeight: '700' },
  quoteMain: { color: C.text, fontSize: 24, fontWeight: '900', marginTop: 4, letterSpacing: -0.5 },
  sub: { color: C.sub, fontSize: 14, textAlign: 'center', marginBottom: 4 },
  guideCard: { borderColor: C.goldDark, paddingVertical: 14 },
  guide: { color: C.gold, fontSize: 15, fontWeight: '900', textAlign: 'center', lineHeight: 21 },
  rowBtn: { marginTop: 12, minHeight: 44 },
  rowBtnText: { fontSize: 15 },
});
