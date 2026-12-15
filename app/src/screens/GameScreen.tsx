import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Game } from '../useGame';
import type { QuestionResult, RoomState } from '../protocol';
import { Button, C, Card, Character, DISPLAY_FONT, MODE_LABEL, ModeIcon } from '../ui';
import { MaskedResult, Reveal } from './Reveal';
import { Animated } from 'react-native';
import { usePop } from '../fx';

/** 투표 중 화면 + 결과 공개 화면 */
/** 마지막 사람이 투표하면 바로 결과로 넘어가지 않고, 모두 투표한 모습을 이만큼 보여준다 */
const ALL_VOTED_HOLD_MS = 1600;

export function GameScreen({ game, state, isHost }: { game: Game; state: RoomState; isHost: boolean }) {
  // 이 질문의 투표 화면을 이 폰에서 봤다면, 결과로 넘어갈 때 "모두 투표 완료"를 잠깐 보여준다
  // (앱을 다시 켜서 결과 중간에 들어온 경우엔 바로 결과)
  const seenVoting = useRef(-1);
  const hold = useRef<{ q: number; until: number } | null>(null);
  const [, rerender] = useState(0);
  if (state.phase === 'voting') seenVoting.current = state.questionIndex;
  else if (seenVoting.current === state.questionIndex && hold.current?.q !== state.questionIndex) {
    hold.current = { q: state.questionIndex, until: Date.now() + ALL_VOTED_HOLD_MS };
  }
  const holding = state.phase !== 'voting' && hold.current?.q === state.questionIndex && Date.now() < hold.current.until;
  useEffect(() => {
    if (!holding || !hold.current) return;
    const t = setTimeout(() => rerender((n) => n + 1), hold.current.until - Date.now());
    return () => clearTimeout(t);
  }, [holding]);

  // 결과가 나오면 서버의 투표 기록은 지워지므로, 잠깐 보여줄 땐 결과의 인원수로 채운다
  const votedCount = holding ? (state.lastResult?.total ?? state.voterCount) : state.votedCount;
  const voterCount = Math.max(state.voterCount, votedCount);
  // 투표 현황은 이름·순서 없이 "투표한 사람 수"만큼 불을 켠다. 누가 먼저 눌렀는지도 알 수 없게 한다.
  const seats = Array.from({ length: voterCount }, (_, i) => i < votedCount);
  const me = state.players.find((p) => p.id === game.playerId);
  // 내가 무엇을 골랐는지는 화면에 남기지 않는다 (옆 사람이 폰 화면을 볼 수 있으므로)
  // 빠르게 두 번 누르면 두 번째는 "이미 투표했어요" 에러가 뜨므로, 질문마다 한 번만 보낸다
  const sentFor = useRef(-1);
  // 누르자마자 "투표 완료"로 바꾼다 (서버 답을 기다리면 잠깐 멈춘 것처럼 보이므로)
  const [sentQ, setSentQ] = useState(-1);
  const vote = (yes: boolean) => {
    if (sentFor.current === state.questionIndex) return;
    sentFor.current = state.questionIndex;
    setSentQ(state.questionIndex);
    void game.vote(yes).then((ok) => {
      if (!ok) {
        sentFor.current = -1; // 실패(인터넷 끊김 등)하면 다시 누를 수 있게
        setSentQ(-1);
      }
    });
  };
  const voted = holding || !!me?.hasVoted || sentQ === state.questionIndex;
  const allVoted = holding || (voterCount > 0 && votedCount >= voterCount);

  // 다음 질문: 누르면 바로 버튼을 내리고 짧게 "넘어가는 중"을 보여준다 (빙글 도는 표시 대신)
  const [nextFor, setNextFor] = useState(-1);
  const goNext = () => {
    if (nextFor === state.questionIndex) return;
    setNextFor(state.questionIndex);
    game.next();
  };
  useEffect(() => {
    if (!game.busy && nextFor === state.questionIndex && state.phase !== 'voting') {
      // 실패해서 같은 질문에 남아 있으면 다시 누를 수 있게
      const t = setTimeout(() => setNextFor(-1), 4000);
      return () => clearTimeout(t);
    }
  }, [game.busy, nextFor, state.questionIndex, state.phase]);

  const progress = `${state.questionIndex + 1} / ${state.questionCount}`;
  const isLast = state.questionIndex + 1 >= state.questionCount;

  return (
    <View style={s.wrap}>
      <View style={s.progressRow}>
        {Array.from({ length: state.questionCount }, (_, i) => (
          <View key={i} style={[s.pip, i < state.questionIndex && s.pipDone, i === state.questionIndex && s.pipNow]} />
        ))}
      </View>
      <View style={s.topRow}>
        <Text style={s.progress}>QUESTION {progress}</Text>
        <View style={s.modeBadge}>
          <ModeIcon mode={state.mode} size={22} />
          <Text style={s.modeText}>{MODE_LABEL[state.mode]} 질문</Text>
        </View>
      </View>
      <Card style={s.qCard}>
        <Text testID="question" style={s.question} lineBreakStrategyIOS="hangul-word">{state.currentQuestion}</Text>
      </Card>

      {state.phase === 'voting' || holding ? (
        <>
          {voted ? (
            <Card style={{ alignItems: 'center' }}>
              <Character kind="anon" color={C.accent} size={64} bg={C.inset} ring={C.gold} />
              <Text testID="voted" style={s.voted}>{allVoted ? '모두 투표 완료!' : '투표 완료'}</Text>
            </Card>
          ) : (
            <View style={s.voteRow}>
              <Button testID="vote-yes" kind="yes" title="예" onPress={() => vote(true)} style={s.voteBtn} textStyle={s.voteText} />
              <Button testID="vote-no" kind="no" title="아니오" onPress={() => vote(false)} style={s.voteBtn} textStyle={s.voteText} />
            </View>
          )}
          <Text testID="vote-progress" style={[s.center, allVoted && s.allDone]}>
            {allVoted ? `${votedCount}명 모두 투표했어요 · 결과 공개!` : `${votedCount} / ${voterCount}명 투표 완료`}
          </Text>
          <View style={s.chips}>
            {seats.map((done, i) => (
              <Seat key={i} done={done} />
            ))}
          </View>
        </>
      ) : (
        state.lastResult && (
          // key: 질문마다 연출을 처음부터 다시
          <ResultStage
            key={state.questionIndex}
            result={state.lastResult}
            footer={
              isHost ? (
                nextFor === state.questionIndex ? (
                  <Text style={s.moving}>{isLast ? '최종 결과로 가는 중…' : '다음 질문으로 넘어가는 중…'}</Text>
                ) : (
                  <Button testID="next" title={isLast ? '최종 결과 보기' : '다음 질문'} onPress={goNext} />
                )
              ) : (
                <Text style={s.center}>방장이 다음으로 넘기길 기다리는 중…</Text>
              )
            }
          />
        )
      )}
    </View>
  );
}

/** 투표 현황 한 칸. 누가 투표하면 튀어 오르며 켜진다 */
function Seat({ done }: { done: boolean }) {
  const pop = usePop(done);
  const lift = done ? pop.interpolate({ inputRange: [0, 1], outputRange: [-14, 0] }) : 0;
  const scale = done ? pop.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) : 1;
  return (
    <Animated.View style={[s.chip, { transform: [{ translateY: lift }, { scale }] }]}>
      <Character kind="anon" color={done ? C.accent : C.cardBorder} size={44} bg={C.inset} ring={done ? C.gold : undefined} dim={!done} />
      {done && <Text style={s.check}>✓</Text>}
    </Animated.View>
  );
}

/** 뜸 들이기 → 숫자 올라가기 → 결과 + 다음 버튼. 남녀 섞임은 게임 중에 보여주지 않는다 (최종 결과에서만). */
function ResultStage({ result, footer }: { result: QuestionResult; footer: React.ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  if (!revealed) return <Reveal result={result} onDone={() => setRevealed(true)} />;
  return (
    <>
      <ResultView result={result} />
      {footer}
    </>
  );
}

export function ResultView({ result, compact, action }: { result: QuestionResult; compact?: boolean; action?: React.ReactNode }) {
  if (result.masked) return <MaskedResult result={result} compact={compact} />;
  const pct = result.total ? result.yes / result.total : 0;
  return (
    <Card style={compact ? undefined : { alignItems: 'center' }}>
      {compact && <Text style={s.histQ} lineBreakStrategyIOS="hangul-word">{result.question}</Text>}
      <Text testID="yes-count" style={compact ? s.bigCompact : s.big}>
        <Text style={{ color: C.yes }}>{result.yes}</Text>
        {!compact && <Text style={s.unit}>명</Text>}
        {compact && <Text style={s.ofTotal}> / {result.total}명</Text>}
      </Text>
      {!compact && <Text style={s.sub}>{result.total}명 중 “예”라고 답한 사람</Text>}
      <View style={[s.bar, compact && { marginTop: 8 }]}>
        <View style={[s.barFill, { width: `${pct * 100}%` }]} />
      </View>
      {action}
    </Card>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 16 },
  progressRow: { flexDirection: 'row', gap: 6, marginTop: 8 },
  pip: { flex: 1, height: 8, borderRadius: 4, backgroundColor: C.cardBorder },
  pipDone: { backgroundColor: C.accent },
  pipNow: { backgroundColor: C.gold },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progress: { fontFamily: DISPLAY_FONT, color: C.gold, fontSize: 16, letterSpacing: 2 },
  modeBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: C.card, borderRadius: 20,
    paddingLeft: 6, paddingRight: 12, paddingTop: 6, borderWidth: 2, borderColor: C.cardBorder,
  },
  modeText: { color: C.text, fontSize: 12, fontWeight: '900', marginBottom: 6 },
  qCard: { minHeight: 200, justifyContent: 'center', borderColor: C.accent, borderBottomWidth: 6 },
  question: { color: C.text, fontSize: 25, fontWeight: '900', textAlign: 'center', lineHeight: 36, letterSpacing: -0.5 },
  voteRow: { flexDirection: 'row', gap: 12 },
  voteBtn: { flex: 1, minHeight: 84, borderRadius: 22 },
  voteText: { fontSize: 24, fontWeight: '900' },
  voted: { color: C.text, fontSize: 20, fontWeight: '900', marginTop: 10 },
  lock: { color: C.sub, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  sub: { color: C.sub, fontSize: 14, textAlign: 'center', marginTop: 6 },
  center: { color: C.sub, textAlign: 'center', fontWeight: '600' },
  allDone: { color: C.gold, fontWeight: '900', fontSize: 16 },
  moving: { color: C.gold, textAlign: 'center', fontWeight: '800', minHeight: 56, lineHeight: 56 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  chip: { alignItems: 'center' },
  check: {
    position: 'absolute', right: -3, bottom: -3, color: '#03251A', backgroundColor: C.yes, fontSize: 10,
    fontWeight: '900', width: 18, height: 18, borderRadius: 9, textAlign: 'center', lineHeight: 18, overflow: 'hidden',
  },
  big: { fontFamily: DISPLAY_FONT, fontSize: 88, lineHeight: 96 },
  unit: { color: C.text, fontSize: 28, fontWeight: '900' },
  bigCompact: { fontFamily: DISPLAY_FONT, fontSize: 28, marginTop: 6 },
  ofTotal: { color: C.sub, fontSize: 18 },
  bar: { height: 14, backgroundColor: C.inset, borderRadius: 7, alignSelf: 'stretch', marginTop: 14, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: C.yes, borderRadius: 7 },
  histQ: { color: C.text, fontSize: 15, fontWeight: '700', lineHeight: 21 },
});
