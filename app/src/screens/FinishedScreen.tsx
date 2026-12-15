import { StyleSheet, Text, View } from 'react-native';
import type { Game } from '../useGame';
import type { PastGame, RoomState } from '../protocol';
import { Button, C, Card, DISPLAY_FONT } from '../ui';
import { ResultView } from './GameScreen';
import { PremiumCard } from './PremiumCard';
import { GenderLine, usePeekFlow } from './GenderPeek';
import { Mascot, MaskIcon } from '../Mascot';
import { COPY } from '../copy';

/** 방 안의 최종 결과 화면 */
export function FinishedScreen({ game, state, isHost }: { game: Game; state: RoomState; isHost: boolean }) {
  // 결제·광고는 게임이 끝날 때 만들어진 내 자리(ticket) 기준. 아직 못 받아왔으면 방 상태로 보여준다.
  const results: Pick<PastGame, 'purchase' | 'history'> =
    game.past && game.past.ticketId === state.myTicket ? game.past : state;
  return (
    <View style={s.wrap}>
      <Header />
      <ResultsBody game={game} results={results} />
      {isHost ? (
        <Button testID="restart" title="새 질문으로 한 판 더" onPress={game.restart} />
      ) : (
        <Text style={s.sub}>방장이 다음 판을 시작할 수 있어요.</Text>
      )}
      <Button title="방 나가기" kind="ghost" onPress={game.leave} />
    </View>
  );
}

/**
 * 지난 게임 결과: 최종 결과에서 방을 나갔을 때, 또는 홈·대기실에서 "지난 게임 결과 보기"를 눌렀을 때.
 * 친구들과 게임이 끝난 뒤에도 혼자 광고를 보거나 결제해서 열어볼 수 있다 (24시간 동안).
 */
export function PastScreen({ game, past, inRoom }: { game: Game; past: PastGame; inRoom: boolean }) {
  return (
    <View style={s.wrap}>
      <Header sub={COPY.pastTitle} />
      <Text testID="past-note" style={s.sub}>{COPY.pastNote}</Text>
      <ResultsBody game={game} results={past} />
      <Button testID="close-past" title={inRoom ? COPY.pastBack : COPY.pastHome} kind="secondary" onPress={game.closePast} />
    </View>
  );
}

function Header({ sub }: { sub?: string }) {
  return (
    <>
      <View style={s.logo}><Mascot width={120} /></View>
      <Text style={s.title}>MASK OFF</Text>
      <Text style={s.kr}>{sub ?? '가면을 벗을 시간'}</Text>
      {!sub && (
        <View style={s.quote}>
          <Text style={s.quoteTop}>누가 “예”라고 했을지는</Text>
          <Text style={s.quoteMain}>각자의 상상에 맡길게요 🤫</Text>
        </View>
      )}
    </>
  );
}

/** 결제 안내 + GOLD MASK 바 + 질문별 결과 (잠긴 줄을 누르면 광고·1회권·GOLD MASK 선택창) */
function ResultsBody({ game, results }: { game: Game; results: Pick<PastGame, 'purchase' | 'history'> }) {
  const peek = usePeekFlow(game, results);
  // GOLD MASK를 가졌는데 꺼 둔 사람에게는 사라고 하지 않는다 (켜기만 하면 되므로)
  const ownerOff = game.lifetime && !game.lifetimeOn;
  const open = results.purchase === 'open' && !ownerOff;
  const blocked = results.purchase === 'blocked' && !ownerOff;
  return (
    <>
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

      {results.history.map((r, i) => (
        <ResultView key={i} result={r} compact action={<GenderLine testID={`lock-${i}`} result={r} onPeek={ownerOff ? undefined : () => peek.open(i)} />} />
      ))}

      {peek.ui}
    </>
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
