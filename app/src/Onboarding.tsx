import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Button, C, Character, DISPLAY_FONT, StarField } from './ui';
import { COPY } from './copy';

const SEEN_KEY = 'truemask.guideSeen';

/** 처음 켠 폰인지 (게임 설명을 아직 안 봤는지). 저장소를 못 읽으면 보여준다 (설명을 못 보는 것보다 낫다) */
export async function shouldShowGuide(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(SEEN_KEY)) !== '1';
  } catch {
    return true;
  }
}

const NATIVE = Platform.OS !== 'web';

/** 1장: 예 / 아니오 버튼 + 이름 없는 투표자들 */
function VoteArt() {
  return (
    <View style={{ alignItems: 'center', gap: 18 }}>
      <View style={s.row}>
        <View style={[s.pill, { backgroundColor: C.yes, borderBottomColor: C.yesDark }]}>
          <Text style={[s.pillText, { color: '#03251A' }]}>예</Text>
        </View>
        <View style={[s.pill, { backgroundColor: C.no, borderBottomColor: C.noDark }]}>
          <Text style={s.pillText}>아니오</Text>
        </View>
      </View>
      <View style={[s.row, { gap: 8 }]}>
        {[0, 1, 2, 3, 4].map((i) => (
          <Character key={i} kind="anon" color={C.accent} size={38} bg={C.inset} />
        ))}
      </View>
    </View>
  );
}

/** 2장: 실제 결과 화면처럼 "예" 숫자 + 막대 */
function CountArt() {
  return (
    <View style={[s.card, { alignItems: 'center' }]}>
      <Text style={s.big}>
        <Text style={{ color: C.yes }}>3</Text>
        <Text style={s.unit}>명</Text>
      </Text>
      <Text style={s.cardSub}>5명 중 “예”라고 답한 사람</Text>
      <View style={s.bar}>
        <View style={[s.barFill, { width: '60%' }]} />
      </View>
    </View>
  );
}

/** 3장: 최종 결과의 잠긴 줄 → 잠시 뒤 열려서 "남녀 둘 다" */
function GenderArt() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setOpen((o) => !o), 1600);
    return () => clearInterval(t);
  }, []);
  return (
    <View style={s.card}>
      <View style={s.headRow}>
        <Text style={s.cardQ}>Q. 이 방에 이상형이 있다</Text>
        <Text style={s.small}>
          <Text style={{ color: C.yes }}>3</Text> / 5명
        </Text>
      </View>
      {open ? (
        <View style={[s.line, s.lineOpen]}>
          <Text style={[s.lineText, { color: C.gold, opacity: 1 }]}>{COPY.both}</Text>
          <Text style={s.lineMeta}>나만 보여요</Text>
        </View>
      ) : (
        <View style={[s.line, s.lineLocked]}>
          <Text style={s.lineText}>{COPY.locked}</Text>
          <Text style={s.lineTap}>{COPY.lockedTap}</Text>
        </View>
      )}
    </View>
  );
}

const ARTS = [VoteArt, CountArt, GenderArt];

/** 처음 켰을 때 한 번 나오는 3장짜리 게임 설명. 홈의 "게임 방법"으로 다시 볼 수 있다. */
export function Onboarding({ onDone }: { onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState(0);
  const fade = useRef(new Animated.Value(0)).current;
  const last = page === COPY.guide.length - 1;

  useEffect(() => {
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 260, useNativeDriver: NATIVE }).start();
  }, [page, fade]);

  const finish = () => {
    void AsyncStorage.setItem(SEEN_KEY, '1').catch(() => {});
    onDone();
  };

  const g = COPY.guide[page];
  const PageArt = ARTS[page];
  return (
    <View style={[StyleSheet.absoluteFill, s.wrap, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 20 }]}>
      <StarField />
      <View style={s.top}>
        {!last && (
          <Pressable testID="guide-skip" onPress={finish} hitSlop={12}>
            <Text style={s.skip}>{COPY.guideSkip}</Text>
          </Pressable>
        )}
      </View>
      <Animated.View
        style={[s.body, { opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}
      >
        <View style={s.art}>
          <PageArt />
        </View>
        <Text style={s.title} accessibilityRole="header">{g.title}</Text>
        <Text style={s.text}>{g.body}</Text>
      </Animated.View>
      <View style={s.bottom}>
        <View style={s.dots}>
          {COPY.guide.map((_, i) => (
            <View key={i} style={[s.dot, i === page && s.dotOn]} />
          ))}
        </View>
        <Button
          testID="guide-next"
          title={last ? COPY.guideStart : COPY.guideNext}
          onPress={last ? finish : () => setPage(page + 1)}
        />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { backgroundColor: C.bg, paddingHorizontal: 24, zIndex: 90 },
  top: { height: 32, alignItems: 'flex-end', justifyContent: 'center', width: '100%', maxWidth: 480, alignSelf: 'center' },
  skip: { color: C.sub, fontSize: 15, fontWeight: '700' },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', width: '100%', maxWidth: 480, alignSelf: 'center' },
  card: {
    width: 290, backgroundColor: C.card, borderRadius: 22, borderWidth: 2, borderColor: C.cardBorder, padding: 16,
  },
  big: { fontFamily: DISPLAY_FONT, fontSize: 64, lineHeight: 70 },
  unit: { color: C.text, fontSize: 22, fontWeight: '900' },
  cardSub: { color: C.sub, fontSize: 13, fontWeight: '700' },
  bar: { height: 12, backgroundColor: C.inset, borderRadius: 6, alignSelf: 'stretch', marginTop: 12, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: C.yes, borderRadius: 6 },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cardQ: { color: C.text, fontSize: 14, fontWeight: '800', flexShrink: 1 },
  small: { fontFamily: DISPLAY_FONT, color: C.sub, fontSize: 18 },
  line: { marginTop: 12, borderRadius: 14, borderWidth: 2, paddingVertical: 10, paddingHorizontal: 10, alignItems: 'center', minHeight: 62, justifyContent: 'center' },
  lineLocked: { borderColor: C.cardBorder, borderStyle: 'dashed', backgroundColor: C.inset },
  lineOpen: { borderColor: C.goldDark, backgroundColor: '#2A1F3F' },
  lineText: { color: C.text, fontSize: 14, fontWeight: '900', opacity: 0.75, textAlign: 'center' },
  lineTap: { color: C.gold, fontSize: 12, fontWeight: '800', marginTop: 4 },
  lineMeta: { color: C.sub, fontSize: 11, fontWeight: '700', marginTop: 4 },
  art: { minHeight: 170, alignItems: 'center', justifyContent: 'center', marginBottom: 28 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pill: { minWidth: 110, height: 64, borderRadius: 20, borderBottomWidth: 5, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  pillText: { color: C.text, fontSize: 22, fontWeight: '900' },
  title: { color: C.text, fontSize: 26, fontWeight: '900', textAlign: 'center', letterSpacing: -0.5 },
  text: { color: C.sub, fontSize: 16, lineHeight: 25, textAlign: 'center', marginTop: 14, fontWeight: '600' },
  bottom: { gap: 18, width: '100%', maxWidth: 480, alignSelf: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.cardBorder },
  dotOn: { width: 22, backgroundColor: C.gold },
});
