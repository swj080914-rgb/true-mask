import { StyleSheet, Text, View } from 'react-native';
import type { Game } from '../useGame';
import type { RoomState } from '../protocol';
import { Button, C, Card, DISPLAY_FONT } from '../ui';
import { ResultView } from './GameScreen';
import { PremiumCard } from './PremiumCard';
import { GenderLine, usePeekFlow } from './GenderPeek';
import { Mascot, MaskIcon } from '../Mascot';
import { COPY } from '../copy';
import { DEMO_ROOM_ID } from '../demoLastGame';

/**
 * 최종 결과. 방 안에서 게임이 끝났을 때, 그리고 방을 나간 뒤 홈에서 "직전 게임 결과"를 볼 때(archived) 같이 쓴다.
 * "한 판 더"는 없다: 끝나면 각자 나가고, 결과는 홈에서 7일 동안 다시 볼 수 있다.
 */
export function FinishedScreen({ game, state, archived, onClose }: {
  game: Game;
  state: RoomState;
  archived?: boolean;
  onClose?: () => void;
}) {
  const peek = usePeekFlow(game, state);
  // GOLD MASK를 가졌는데 꺼 둔 사람에게는 사라고 하지 않는다 (켜기만 하면 되므로)
  const ownerOff = game.lifetime && !game.lifetimeOn;
  const open = state.purchase === 'open' && !ownerOff;
  const blocked = state.purchase === 'blocked' && !ownerOff;

  return (
    <View style={s.wrap}>
      <View style={s.logo}><Mascot width={120} /></View>
      <Text style={s.title}>MASK OFF</Text>
      <Text style={s.kr}>{archived ? COPY.lastGameTitle : '가면을 벗을 시간'}</Text>
      {archived && state.finishedAt && <Text style={s.sub}>{formatWhen(state.finishedAt)}</Text>}
      {archived && state.roomId === DEMO_ROOM_ID && <Text testID="demo-tag" style={s.sub}>{COPY.lastGameDemo}</Text>}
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

      {archived ? (
        <Button testID="last-close" title={COPY.lastGameClose} kind="secondary" onPress={() => onClose?.()} />
      ) : (
        <>
          <Text style={s.sub}>{COPY.lastGameKeep}</Text>
          <Button testID="leave" title="방 나가기" kind="secondary" onPress={game.leave} />
        </>
      )}
    </View>
  );
}

/** 끝난 시각을 "12월 20일 오후 3:05"처럼 */
function formatWhen(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const h = d.getHours();
  const ampm = h < 12 ? '오전' : '오후';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${ampm} ${hh}:${String(d.getMinutes()).padStart(2, '0')}`;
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
