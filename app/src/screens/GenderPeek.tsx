import { useRef, useState, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Burst, usePop } from '../fx';
import type { Game } from '../useGame';
import type { QuestionResult, RoomState } from '../protocol';
import { C } from '../ui';
import { Slot, useSlotStop } from '../Slot';
import { COPY } from '../copy';
import { PurchaseSheet } from './PurchaseSheet';
import { RewardedAd } from '../RewardedAd';

/**
 * 결과 숫자 아래 한 줄: "예"에 남녀가 섞였는지.
 * - 내가 연 질문: 남녀 둘 다 / 한쪽 성별뿐 (나에게만 보인다)
 * - 열 수 있는 질문: 잠긴 줄. 누르면 선택창 (광고 / 1회권 / GOLD MASK)
 * - 익명 보호로 숨긴 질문: 안내 한 줄
 * 남녀 인원 숫자는 서버가 보내지 않는다.
 */
export function GenderLine({ result, onPeek, testID, still }: {
  result: QuestionResult;
  onPeek?: () => void;
  testID?: string;
  /** 들어올 때 이미 열려 있던 답은 슬롯을 돌리지 않는다 (지난 게임을 다시 볼 때) */
  still?: boolean;
}) {
  const wasLocked = useRef(!result.yesGenders).current;
  if (result.yesGenders) {
    return <GenderOpen both={result.yesGenders === 'both'} spin={wasLocked || !still} testID={testID ? `${testID}-open` : 'gender-open'} />;
  }
  if (result.genderHidden) {
    return <Text style={s.hidden}>{COPY.hidden}</Text>;
  }
  if (result.canPeek && onPeek) {
    return (
      <Pressable
        testID={testID}
        accessibilityRole="button"
        onPress={onPeek}
        style={({ pressed }) => [s.box, s.locked, pressed && { opacity: 0.6 }]}
      >
        <Slot />
        <Text style={s.answer}>{COPY.locked}</Text>
        <Text style={[s.mine, { color: C.gold }]}>{COPY.lockedTap}</Text>
      </Pressable>
    );
  }
  return null;
}

/** 열린 답: 슬롯이 돌다가 왼쪽부터 멈추고, 다 멈추면 답이 튀어나온다 */
function GenderOpen({ both, spin, testID }: { both: boolean; spin: boolean; testID: string }) {
  const { stopped, onStop } = useSlotStop(spin);
  const pop = usePop(stopped, { friction: 4, tension: 110 });
  return (
    <View testID={testID} accessibilityLiveRegion="polite" style={[s.box, stopped && !both ? s.boxOne : s.boxBoth]}>
      <Slot answer={both ? 'both' : 'one'} spin={spin} onStop={onStop} />
      {stopped ? (
        <Animated.Text
          style={[s.answer, both && { color: C.gold }, spin && { transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] }]}
        >
          {both ? COPY.both : COPY.one}
        </Animated.Text>
      ) : (
        <Text style={[s.answer, { color: C.gold }]}>{COPY.guideDrum}</Text>
      )}
      <Text style={s.mine}>🔒 나만 보여요</Text>
      {spin && stopped && <Burst trigger={stopped} radius={110} />}
    </View>
  );
}

/** 선택창 + 보상형 광고를 묶은 것. open(질문 번호) 또는 open(-1: 전부 보기) 으로 연다. */
export function usePeekFlow(game: Game, state: RoomState): { open: (idx: number) => void; ui: ReactNode } {
  const [sheet, setSheet] = useState<number | null>(null);
  const [adFor, setAdFor] = useState<number | null>(null);
  const ui = (
    <>
      <PurchaseSheet
        game={game}
        state={state}
        questionIdx={sheet}
        onClose={() => setSheet(null)}
        onWatchAd={(idx) => {
          setSheet(null);
          setAdFor(idx);
        }}
      />
      <RewardedAd
        visible={adFor !== null}
        onClose={() => setAdFor(null)}
        onReward={(token) => {
          const idx = adFor;
          setAdFor(null);
          if (idx !== null) void game.peek(idx, token);
        }}
      />
    </>
  );
  return { open: setSheet, ui };
}

const s = StyleSheet.create({
  box: { marginTop: 14, alignSelf: 'stretch', borderRadius: 14, borderWidth: 2, paddingVertical: 12, paddingHorizontal: 12, alignItems: 'center' },
  boxBoth: { borderColor: C.goldDark, backgroundColor: '#2A1F3F' },
  boxOne: { borderColor: C.cardBorder, backgroundColor: C.inset },
  mine: { color: C.sub, fontSize: 12, lineHeight: 17, fontWeight: '800', marginTop: 3 },
  answer: { color: C.text, fontSize: 16, lineHeight: 22, fontWeight: '900', textAlign: 'center', marginTop: 9 },
  locked: { borderColor: C.cardBorder, borderStyle: 'dashed', backgroundColor: C.inset },
  hidden: { color: C.sub, fontSize: 12, textAlign: 'center', marginTop: 12 },
});
