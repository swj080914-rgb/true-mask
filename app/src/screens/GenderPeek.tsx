import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Game } from '../useGame';
import type { QuestionResult, RoomState } from '../protocol';
import { C } from '../ui';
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
export function GenderLine({ result, onPeek, testID }: { result: QuestionResult; onPeek?: () => void; testID?: string }) {
  if (result.yesGenders) {
    const both = result.yesGenders === 'both';
    return (
      <View testID={testID ? `${testID}-open` : 'gender-open'} style={[s.box, both ? s.boxBoth : s.boxOne]}>
        <Text style={[s.answer, { color: both ? C.gold : C.text }]}>{both ? `👫 ${COPY.both}` : `👤 ${COPY.one}`}</Text>
        <Text style={s.onlyMe}>🔒 {COPY.onlyMe}</Text>
      </View>
    );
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
        <Text style={s.lockedText}>{COPY.locked}</Text>
        <Text style={s.tap}>{COPY.lockedTap}</Text>
      </Pressable>
    );
  }
  return null;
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
  box: { marginTop: 14, alignSelf: 'stretch', borderRadius: 14, borderWidth: 2, paddingVertical: 10, paddingHorizontal: 12, alignItems: 'center' },
  boxBoth: { borderColor: C.goldDark, backgroundColor: '#2A1F3F' },
  boxOne: { borderColor: C.cardBorder, backgroundColor: C.inset },
  answer: { fontSize: 16, fontWeight: '900', textAlign: 'center' },
  onlyMe: { color: C.sub, fontSize: 11, fontWeight: '700', marginTop: 4 },
  locked: { borderColor: C.cardBorder, borderStyle: 'dashed', backgroundColor: C.inset },
  lockedText: { color: C.text, fontSize: 15, fontWeight: '900', opacity: 0.75, textAlign: 'center' },
  tap: { color: C.gold, fontSize: 12, fontWeight: '800', marginTop: 4 },
  hidden: { color: C.sub, fontSize: 12, textAlign: 'center', marginTop: 12 },
});
