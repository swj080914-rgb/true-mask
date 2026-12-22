import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Button, C, Character, DISPLAY_FONT, Highlight, StarField } from './ui';
import { COPY } from './copy';
import { RoomExample } from './GoldMask';
import { Burst, usePop } from './fx';

const SEEN_KEY = 'truemask.guideSeen';
const AD_IMG = require('../assets/ad-tv.png');
const GOLD_IMG = require('../assets/gold-mask-icon.png');

/** 처음 켠 폰인지 (게임 설명을 아직 안 봤는지). 저장소를 못 읽으면 보여준다 (설명을 못 보는 것보다 낫다) */
export async function shouldShowGuide(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(SEEN_KEY)) !== '1';
  } catch {
    return true;
  }
}

const NATIVE = Platform.OS !== 'web';

/** 0, 1, 2 … 단계를 정해진 시간마다 넘기고, 끝나면 처음부터 다시 */
function useSteps(durations: number[]) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setStep((s) => (s + 1) % durations.length), durations[step]);
    return () => clearTimeout(t);
  }, [step, durations]);
  return step;
}

/* ───────── 1장: 몰래 투표 ───────── */

function Voter({ on, i }: { on: boolean; i: number }) {
  const pop = usePop(on);
  return (
    <Animated.View
      style={{
        transform: [
          { scale: on ? pop.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) : 1 },
          { translateY: on ? pop.interpolate({ inputRange: [0, 1], outputRange: [-14, 0] }) : 0 },
        ],
      }}
    >
      <Character kind="anon" color={on ? C.accent : C.cardBorder} size={44} bg={C.inset} ring={on ? C.gold : undefined} dim={!on} />
      {on && (
        <Animated.View style={[s.check, { opacity: pop }]}>
          <Text style={s.checkText}>✓</Text>
        </Animated.View>
      )}
      <Text style={[s.q, { opacity: on ? 0 : 0.6 }]}>{i % 2 ? '?' : ''}</Text>
    </Animated.View>
  );
}

const VOTE_STEPS = [700, 450, 450, 450, 450, 1500];
function VoteArt() {
  const n = useSteps(VOTE_STEPS); // 투표한 사람 수 (0 ~ 5)
  const press = usePop(n, { friction: 3, tension: 180 });
  const pressed = n > 0 && n < 6;
  const yesTurn = n % 2 === 1;
  const btnScale = (mine: boolean) =>
    pressed && mine ? press.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) : 1;
  return (
    <View style={{ alignItems: 'center', gap: 22 }}>
      <View style={s.row}>
        <Animated.View style={[s.pill, { backgroundColor: C.yes, borderBottomColor: C.yesDark, transform: [{ scale: btnScale(yesTurn) }] }]}>
          <Text style={[s.pillText, { color: '#03251A' }]}>예</Text>
        </Animated.View>
        <Animated.View style={[s.pill, { backgroundColor: C.no, borderBottomColor: C.noDark, transform: [{ scale: btnScale(!yesTurn) }] }]}>
          <Text style={s.pillText}>아니오</Text>
        </Animated.View>
      </View>
      <View style={[s.row, { gap: 10 }]}>
        {[0, 1, 2, 3, 4].map((i) => (
          <Voter key={i} i={i} on={i < n} />
        ))}
      </View>
      <View style={s.tag}>
        <Text style={s.tagText}>{n} / 5명 투표 완료</Text>
      </View>
    </View>
  );
}

/* ───────── 2장: 두구두구 → 숫자 공개 ───────── */

const COUNT_STEPS = [1300, 160, 160, 160, 2200];
function CountArt() {
  const step = useSteps(COUNT_STEPS); // 0 두구두구, 1~3 숫자 올라감, 4 공개
  const shake = useRef(new Animated.Value(0)).current;
  const reveal = usePop(step === 4, { friction: 3, tension: 120 });
  const bar = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (step === 0) {
      bar.setValue(0);
      shake.setValue(0);
      Animated.loop(
        Animated.sequence([
          Animated.timing(shake, { toValue: 1, duration: 60, useNativeDriver: NATIVE }),
          Animated.timing(shake, { toValue: -1, duration: 60, useNativeDriver: NATIVE }),
        ]),
        { iterations: 10 },
      ).start(() => shake.setValue(0));
    }
    if (step === 4) Animated.timing(bar, { toValue: 1, duration: 700, easing: Easing.out(Easing.back(1.5)), useNativeDriver: false }).start();
  }, [step, shake, bar]);

  const shown = step === 0 ? null : Math.min(step, 3);
  const done = step === 4;
  return (
    <Animated.View
      style={[
        s.card,
        { alignItems: 'center' },
        done && { borderColor: C.yes },
        { transform: [{ translateX: shake.interpolate({ inputRange: [-1, 1], outputRange: [-5, 5] }) }, { rotate: shake.interpolate({ inputRange: [-1, 1], outputRange: ['-1.5deg', '1.5deg'] }) }] },
      ]}
    >
      {done && <Burst trigger={step} radius={120} />}
      {shown === null ? (
        <Text style={s.drum}>{COPY.guideDrum}</Text>
      ) : (
        <Animated.Text
          style={[s.big, done && { transform: [{ scale: reveal.interpolate({ inputRange: [0, 1], outputRange: [1.6, 1] }) }] }]}
        >
          <Text style={{ color: C.yes }}>{shown}</Text>
          <Text style={s.unit}>명</Text>
        </Animated.Text>
      )}
      <Text style={s.cardSub}>5명 중 “예”라고 답한 사람</Text>
      <View style={s.bar}>
        <Animated.View style={[s.barFill, { width: bar.interpolate({ inputRange: [0, 1], outputRange: ['0%', '60%'] }) }]} />
      </View>
    </Animated.View>
  );
}

/* ───────── 3장: 잠긴 줄 → 광고 / GOLD MASK → 열림 ───────── */

const GENDER_STEPS = [1300, 1700, 2400];
function GenderArt() {
  const step = useSteps(GENDER_STEPS); // 0 잠김, 1 여는 방법 둘, 2 열림
  const pulse = useRef(new Animated.Value(0)).current;
  const enter = usePop(step, { friction: 5, tension: 110 });

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 500, useNativeDriver: NATIVE }),
        Animated.timing(pulse, { toValue: 0, duration: 500, useNativeDriver: NATIVE }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const rise = { opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] };
  return (
    <View style={[s.card, step === 2 && s.cardGold]}>
      <View style={s.headRow}>
        <Text style={s.cardQ}>Q. 이 방에 이상형이 있다</Text>
        <Text style={s.small}>
          <Text style={{ color: C.yes }}>3</Text> / 5명
        </Text>
      </View>
      {step === 0 && (
        <Animated.View style={[s.line, s.lineLocked, { transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) }] }]}>
          <Text style={s.lineText}>{COPY.locked}</Text>
          <Text style={s.lineTap}>{COPY.lockedTap}</Text>
        </Animated.View>
      )}
      {step === 1 && (
        <Animated.View style={[s.optRow, rise]}>
          <View style={[s.opt, s.optAd]}>
            <Image source={AD_IMG} style={s.adImg} resizeMode="contain" />
            <Text style={s.optText}>{COPY.guideAd}</Text>
          </View>
          <Text style={s.or}>또는</Text>
          <Animated.View style={[s.opt, s.optGold, { transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }] }]}>
            <Image source={GOLD_IMG} style={s.goldImg} resizeMode="contain" />
            <Text style={[s.optText, { color: C.gold }]}>GOLD MASK</Text>
          </Animated.View>
        </Animated.View>
      )}
      {step === 2 && (
        <Animated.View style={[s.line, s.lineOpen, { transform: [{ scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] }]}>
          <Burst trigger={step} radius={110} />
          <Text style={s.openText}>{COPY.both}</Text>
          <Text style={s.lineMeta}>🔒 나만 보여요</Text>
        </Animated.View>
      )}
    </View>
  );
}

/* ───────── 4장: 직전 게임 탭을 밀면 → 결과가 옆에서 들어옴 ───────── */

const LAST_STEPS = [1200, 800, 2600];
function LastArt() {
  const step = useSteps(LAST_STEPS); // 0 홈, 1 탭을 왼쪽으로 밂, 2 결과가 들어옴
  const pull = useRef(new Animated.Value(0)).current; // 0 → 1: 탭이 끌려감
  const slide = useRef(new Animated.Value(0)).current; // 0 → 1: 결과 화면이 들어옴

  useEffect(() => {
    if (step === 0) {
      pull.setValue(0);
      slide.setValue(0);
    }
    if (step === 1) Animated.timing(pull, { toValue: 1, duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
    if (step === 2) Animated.spring(slide, { toValue: 1, friction: 8, tension: 70, useNativeDriver: NATIVE }).start();
  }, [step, pull, slide]);

  const W = 260;
  return (
    <View style={[s.phone, { width: W }]}>
      {/* 홈 */}
      <Animated.View
        style={[
          s.phoneScreen,
          { transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, -W * 0.3] }) }], opacity: slide.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }) },
        ]}
      >
        <Text style={s.miniLogo}>TRUE MASK</Text>
        <View style={s.miniField} />
        <View style={[s.miniField, { width: '60%' }]} />
        <View style={s.miniBtn} />
        <Animated.View style={[s.miniTab, { transform: [{ translateX: pull.interpolate({ inputRange: [0, 1], outputRange: [0, -W * 0.25] }) }] }]}>
          <Text style={s.miniTabText}>‹ 직전 게임</Text>
          <Animated.View style={[s.finger, { opacity: pull.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0, 1, 1] }) }]} />
        </Animated.View>
      </Animated.View>
      {/* 직전 게임 결과 */}
      <Animated.View
        style={[s.phoneScreen, s.phoneResult, { transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [W, 0] }) }] }]}
      >
        {step === 2 && <Burst trigger={step} radius={100} />}
        <Text style={[s.miniLogo, { fontSize: 22 }]}>MASK OFF</Text>
        <Text style={s.miniSub}>직전 게임 결과</Text>
        {[4, 2, 5].map((n, i) => (
          <View key={i} style={s.miniRow}>
            <View style={s.miniBar}>
              <View style={[s.miniBarFill, { width: `${(n / 6) * 100}%` }]} />
            </View>
            <Text style={s.miniNum}>{n}/6</Text>
          </View>
        ))}
      </Animated.View>
    </View>
  );
}

/* ───────── 3장의 주의사항: 봐야 다음 장으로 넘어간다 ───────── */

/** "주의사항 보기" 버튼. nudge 가 커질 때마다(잠긴 "다음"을 누를 때마다) 좌우로 흔들린다 */
function CautionButton({ nudge, onPress }: { nudge: number; onPress: () => void }) {
  const pulse = useRef(new Animated.Value(0)).current;
  const shake = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const step = (toValue: number) => Animated.timing(pulse, { toValue, duration: 600, useNativeDriver: NATIVE });
    const loop = Animated.loop(Animated.sequence([step(1), step(0)]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  useEffect(() => {
    if (!nudge) return;
    shake.setValue(0);
    Animated.sequence([-8, 8, -5, 0].map((toValue) => Animated.timing(shake, { toValue, duration: 80, useNativeDriver: NATIVE }))).start();
  }, [nudge, shake]);
  return (
    <Animated.View
      style={{ marginTop: 18, transform: [{ translateX: shake }, { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) }] }}
    >
      <Pressable testID="caution-open" accessibilityRole="button" onPress={onPress} style={s.care}>
        <Text style={s.careText}>{COPY.cautionOpen}</Text>
      </Pressable>
    </Animated.View>
  );
}

/** 아래에서 올라오는 주의사항 창. "확인했어요"를 누르면 바로 다음 장으로 간다 */
function CautionSheet({ bottom, onDone }: { bottom: number; onDone: () => void }) {
  const up = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(up, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
  }, [up]);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, s.dim, { opacity: up }]}>
      <Animated.View
        testID="caution-sheet"
        accessibilityViewIsModal
        style={[s.sheet, { paddingBottom: bottom + 20, transform: [{ translateY: up.interpolate({ inputRange: [0, 1], outputRange: [360, 0] }) }] }]}
      >
        <View style={s.sheetBody}>
          <View style={s.warnBadge}>
            <Text style={s.warnBadgeText}>{COPY.cautionTag}</Text>
          </View>
          <Text style={s.sheetTitle} accessibilityRole="header">
            <Highlight text={COPY.cautionTitle} hi={COPY.cautionHi} />
          </Text>
          <View style={s.rooms}>
            <RoomExample men={2} women={2} ok count label={COPY.cautionOk} />
            <RoomExample men={3} women={1} count label={COPY.cautionNo} />
          </View>
          <Text style={s.sheetWhy}>{COPY.cautionWhy}</Text>
          <Button testID="caution-done" kind="gold" title={COPY.cautionDone} onPress={onDone} style={{ alignSelf: 'stretch' }} />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const ARTS = [VoteArt, CountArt, GenderArt, LastArt];

/** 처음 켰을 때 한 번 나오는 4장짜리 게임 설명. 홈의 "게임 방법"으로 다시 볼 수 있다. */
export function Onboarding({ onDone }: { onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState(0);
  const [caution, setCaution] = useState(false); // 주의사항 창이 떠 있는지
  const [nudge, setNudge] = useState(0);
  const enter = useRef(new Animated.Value(0)).current;
  const text = useRef(new Animated.Value(0)).current;
  const halo = useRef(new Animated.Value(0)).current;
  const last = page === COPY.guide.length - 1;
  // 세로가 짧은 폰(아이폰 SE 등)에서는 그림과 제목을 줄여 맨 아래 안내까지 한 화면에 들어오게 한다
  const short = useWindowDimensions().height - insets.top - insets.bottom < 680;
  const zoom = short ? 0.8 : 1;

  // 장이 바뀔 때: 그림이 오른쪽에서 튀어 들어오고, 글이 뒤따라 올라온다
  useEffect(() => {
    enter.setValue(0);
    text.setValue(0);
    Animated.parallel([
      Animated.spring(enter, { toValue: 1, friction: 6, tension: 70, useNativeDriver: NATIVE }),
      Animated.timing(text, { toValue: 1, duration: 420, delay: 180, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }),
    ]).start();
  }, [page, enter, text]);

  // 그림 뒤에서 숨 쉬듯 빛나는 원
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(halo, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
        Animated.timing(halo, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [halo]);

  const finish = () => {
    void AsyncStorage.setItem(SEEN_KEY, '1').catch(() => {});
    onDone();
  };

  const next = () => {
    setCaution(false);
    setPage(page + 1);
  };

  const g = COPY.guide[page];
  const PageArt = ARTS[page];
  return (
    <View style={[StyleSheet.absoluteFill, s.wrap, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 20 }]}>
      <StarField />
      <View style={s.top}>
        <Text style={s.step}>
          <Text style={{ color: C.gold }}>{page + 1}</Text> / {COPY.guide.length}
        </Text>
        {!last && !g.caution && (
          <Pressable testID="guide-skip" onPress={finish} hitSlop={12}>
            <Text style={s.skip}>{COPY.guideSkip}</Text>
          </Pressable>
        )}
      </View>
      {/* 작은 폰이나 큰 글씨 설정에서 다 안 들어가면 스크롤된다 */}
      <ScrollView key={page} style={s.scroll} contentContainerStyle={s.body} alwaysBounceVertical={false}>
        <View style={[s.art, { minHeight: 230 * zoom }, short && { marginBottom: 16 }]}>
          <Animated.View
            pointerEvents="none"
            style={[
              s.halo,
              last && { backgroundColor: C.gold },
              {
                opacity: halo.interpolate({ inputRange: [0, 1], outputRange: [0.14, 0.3] }),
                transform: [{ scale: halo.interpolate({ inputRange: [0, 1], outputRange: short ? [0.6, 0.73] : [0.9, 1.12] }) }],
              },
            ]}
          />
          <Animated.View
            style={{
              marginVertical: short ? -20 : 0, // 줄여 그린 만큼 자리도 줄인다
              opacity: enter.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
              transform: [
                { translateX: enter.interpolate({ inputRange: [0, 1], outputRange: [60, 0] }) },
                { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.8 * zoom, zoom] }) },
              ],
            }}
          >
            <PageArt />
          </Animated.View>
        </View>
        <Animated.View
          style={{ alignItems: 'center', opacity: text, transform: [{ translateY: text.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }}
        >
          <Text style={[s.title, short && s.titleShort]} accessibilityRole="header">
            <Highlight text={g.title} hi={g.hi} />
          </Text>
          <Text style={[s.text, short && s.tight]}>{g.body}</Text>
          {g.note && <Text style={[s.note, short && s.tight]}>✦ {g.note} ✦</Text>}
          {g.warn && (
            <View testID="guide-warn" style={s.warn}>
              <View style={s.warnBadge}>
                <Text style={s.warnBadgeText}>주의</Text>
              </View>
              <Text style={s.warnText}>
                <Highlight text={g.warn} hi={g.warnHi} style={s.warnHi} />
              </Text>
            </View>
          )}
          {g.caution && <CautionButton nudge={nudge} onPress={() => setCaution(true)} />}
        </Animated.View>
      </ScrollView>
      <View style={s.bottom}>
        <View style={s.dots}>
          {COPY.guide.map((_, i) => (
            <View key={i} style={[s.dot, i === page && s.dotOn, i < page && s.dotDone]} />
          ))}
        </View>
        {g.caution ? (
          <Button testID="guide-locked" title={COPY.cautionFirst} onPress={() => setNudge(nudge + 1)} style={s.locked} textStyle={s.lockedText} />
        ) : (
          <Button
            testID="guide-next"
            kind={last ? 'gold' : 'primary'}
            title={last ? COPY.guideStart : COPY.guideNext}
            onPress={last ? finish : next}
          />
        )}
      </View>
      {caution && <CautionSheet bottom={insets.bottom} onDone={next} />}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { backgroundColor: C.bg, paddingHorizontal: 24, zIndex: 90 },
  top: {
    height: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%', maxWidth: 480, alignSelf: 'center',
    zIndex: 1, // 아래 스크롤 영역이 이 줄 뒤까지 올라오므로 "건너뛰기"가 눌리게 위에 둔다
  },
  step: { fontFamily: DISPLAY_FONT, color: C.sub, fontSize: 18, letterSpacing: 2 },
  skip: { color: C.sub, fontSize: 15, fontWeight: '700' },
  // 옆 여백과 맨 윗줄 뒤까지 넓혀 둔다: 튀어 들어오는 그림과 뒤의 빛이 잘려 보이지 않게
  scroll: { flex: 1, marginHorizontal: -24, marginTop: -40 },
  body: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingTop: 40 },
  art: { alignItems: 'center', justifyContent: 'center', marginBottom: 26, alignSelf: 'stretch' },
  halo: { position: 'absolute', width: 280, height: 280, borderRadius: 140, backgroundColor: C.accent },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pill: { minWidth: 116, height: 66, borderRadius: 22, borderBottomWidth: 6, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  pillText: { color: C.text, fontSize: 24, fontWeight: '900' },
  check: {
    position: 'absolute', right: -4, bottom: 10, width: 18, height: 18, borderRadius: 9, backgroundColor: C.yes,
    alignItems: 'center', justifyContent: 'center',
  },
  checkText: { color: '#03251A', fontSize: 11, fontWeight: '900' },
  q: { fontFamily: DISPLAY_FONT, color: C.sub, fontSize: 14, textAlign: 'center', height: 16 },
  tag: { backgroundColor: C.card, borderRadius: 14, borderWidth: 2, borderColor: C.cardBorder, paddingHorizontal: 14, paddingVertical: 6 },
  tagText: { color: C.text, fontSize: 13, fontWeight: '800' },
  card: {
    width: 300, backgroundColor: C.card, borderRadius: 24, borderWidth: 2, borderColor: C.cardBorder, borderBottomWidth: 6, padding: 18,
  },
  cardGold: { borderColor: C.gold, borderBottomColor: C.goldDark },
  drum: { color: C.gold, fontSize: 30, fontWeight: '900', height: 76, lineHeight: 76 },
  big: { fontFamily: DISPLAY_FONT, fontSize: 70, lineHeight: 76 },
  unit: { color: C.text, fontSize: 24, fontWeight: '900' },
  cardSub: { color: C.sub, fontSize: 13, fontWeight: '700' },
  bar: { height: 14, backgroundColor: C.inset, borderRadius: 7, alignSelf: 'stretch', marginTop: 14, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: C.yes, borderRadius: 7 },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cardQ: { color: C.text, fontSize: 14, fontWeight: '800', flexShrink: 1 },
  small: { fontFamily: DISPLAY_FONT, color: C.sub, fontSize: 18 },
  line: {
    marginTop: 14, borderRadius: 16, borderWidth: 2, paddingVertical: 10, paddingHorizontal: 10, alignItems: 'center', height: 76, justifyContent: 'center',
  },
  lineLocked: { borderColor: C.cardBorder, borderStyle: 'dashed', backgroundColor: C.inset },
  lineOpen: { borderColor: C.gold, backgroundColor: '#2A1F3F' },
  lineText: { color: C.text, fontSize: 14, fontWeight: '900', opacity: 0.75, textAlign: 'center' },
  lineTap: { color: C.gold, fontSize: 12, fontWeight: '800', marginTop: 4 },
  openText: { color: C.gold, fontSize: 16, fontWeight: '900', textAlign: 'center' },
  lineMeta: { color: C.sub, fontSize: 11, fontWeight: '700', marginTop: 4 },
  optRow: { marginTop: 14, height: 76, flexDirection: 'row', alignItems: 'center', gap: 8 },
  opt: { flex: 1, height: 76, borderRadius: 16, borderWidth: 2, borderBottomWidth: 4, alignItems: 'center', justifyContent: 'center', gap: 4 },
  optAd: { backgroundColor: C.inset, borderColor: C.cardBorder },
  optGold: { backgroundColor: '#2A1F3F', borderColor: C.gold, borderBottomColor: C.goldDark },
  adImg: { width: 34, height: 32 },
  goldImg: { width: 44, height: 33 },
  optText: { color: C.text, fontSize: 12, fontWeight: '900' },
  or: { color: C.sub, fontSize: 11, fontWeight: '800' },
  title: { color: C.text, fontSize: 30, fontWeight: '900', textAlign: 'center', letterSpacing: -0.6, lineHeight: 38 },
  titleShort: { fontSize: 26, lineHeight: 33 },
  tight: { marginTop: 8 },
  text: { color: C.sub, fontSize: 16, lineHeight: 25, textAlign: 'center', marginTop: 14, fontWeight: '600' },
  note: { color: C.gold, fontSize: 13, fontWeight: '800', marginTop: 14 },
  warn: {
    marginTop: 12, borderRadius: 14, borderWidth: 2, borderColor: C.gold, borderBottomWidth: 4, borderBottomColor: C.goldDark,
    backgroundColor: '#2A1F3F', paddingVertical: 8, paddingHorizontal: 14, alignItems: 'center', alignSelf: 'center', gap: 5,
  },
  warnBadge: { backgroundColor: C.gold, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 1 },
  warnBadgeText: { color: '#2A1A00', fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  warnText: { color: C.text, fontSize: 16, lineHeight: 22, fontWeight: '900', textAlign: 'center', letterSpacing: -0.3 },
  warnHi: { fontSize: 19 },
  care: {
    minHeight: 48, borderRadius: 999, borderWidth: 2, borderColor: C.gold, borderBottomWidth: 4, borderBottomColor: C.goldDark,
    backgroundColor: '#2A1F3F', paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center',
  },
  careText: { color: C.gold, fontSize: 16, fontWeight: '900' },
  locked: { backgroundColor: C.accentDim, borderBottomColor: C.card },
  lockedText: { color: C.sub, fontSize: 16 },
  dim: { backgroundColor: 'rgba(5,3,12,0.75)', justifyContent: 'flex-end', zIndex: 2 },
  sheet: { backgroundColor: C.card, borderTopWidth: 2, borderTopColor: C.gold, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 24, paddingHorizontal: 24 },
  sheetBody: { alignItems: 'center', width: '100%', maxWidth: 480, alignSelf: 'center' },
  sheetTitle: { color: C.text, fontSize: 24, lineHeight: 32, fontWeight: '900', textAlign: 'center', letterSpacing: -0.5, marginTop: 10 },
  rooms: { flexDirection: 'row', gap: 8, alignSelf: 'stretch', marginTop: 18 },
  sheetWhy: { color: C.sub, fontSize: 16, lineHeight: 24, fontWeight: '600', textAlign: 'center', marginTop: 14, marginBottom: 18 },
  phone: {
    height: 200, borderRadius: 22, borderWidth: 3, borderColor: C.cardBorder, backgroundColor: C.bg, overflow: 'hidden',
  },
  phoneScreen: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, padding: 16, paddingTop: 48, gap: 10, alignItems: 'center' },
  phoneResult: { backgroundColor: C.card, paddingTop: 20 },
  miniLogo: { fontFamily: DISPLAY_FONT, color: C.gold, fontSize: 20, letterSpacing: 1 },
  miniSub: { color: C.sub, fontSize: 12, fontWeight: '800', marginTop: -6 },
  miniField: { height: 16, width: '80%', borderRadius: 6, backgroundColor: C.inset, borderWidth: 1, borderColor: C.cardBorder },
  miniBtn: { height: 26, width: '80%', borderRadius: 10, backgroundColor: C.accent, marginTop: 4 },
  miniTab: {
    position: 'absolute', top: 8, right: -6, flexDirection: 'row', alignItems: 'center',
    backgroundColor: C.card, borderWidth: 2, borderColor: C.gold, borderRadius: 14, paddingVertical: 4, paddingLeft: 10, paddingRight: 14,
  },
  miniTabText: { color: C.gold, fontSize: 12, fontWeight: '900' },
  finger: { position: 'absolute', left: 30, top: 14, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(255,255,255,0.55)', borderWidth: 2, borderColor: '#fff' },
  miniRow: { flexDirection: 'row', alignItems: 'center', gap: 8, width: '100%' },
  miniBar: { flex: 1, height: 10, borderRadius: 5, backgroundColor: C.inset, overflow: 'hidden' },
  miniBarFill: { height: '100%', backgroundColor: C.yes, borderRadius: 5 },
  miniNum: { color: C.text, fontSize: 12, fontWeight: '900', width: 30, textAlign: 'right' },
  bottom: { gap: 18, width: '100%', maxWidth: 480, alignSelf: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.cardBorder },
  dotDone: { backgroundColor: C.accent },
  dotOn: { width: 26, backgroundColor: C.gold },
});
