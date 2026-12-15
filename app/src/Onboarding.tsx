import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Button, C, Character, DISPLAY_FONT, StarField } from './ui';
import { COPY } from './copy';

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

/** 값이 바뀔 때마다 0 → 1 로 튀어 오르는 애니메이션 값 */
function usePop(trigger: unknown, opts: { friction?: number; tension?: number } = {}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    v.setValue(0);
    Animated.spring(v, { toValue: 1, friction: opts.friction ?? 4, tension: opts.tension ?? 140, useNativeDriver: NATIVE }).start();
  }, [trigger, v, opts.friction, opts.tension]);
  return v;
}

/** 금색 반짝이가 사방으로 터진다 (trigger 가 바뀔 때마다) */
function Burst({ trigger, radius = 90 }: { trigger: unknown; radius?: number }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
  }, [trigger, v]);
  return (
    <View pointerEvents="none" style={s.burst}>
      {Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2;
        const r = radius * (i % 2 ? 0.75 : 1);
        return (
          <Animated.Text
            key={i}
            style={[
              s.spark,
              i % 3 === 0 && { color: C.yes },
              {
                opacity: v.interpolate({ inputRange: [0, 0.15, 0.7, 1], outputRange: [0, 1, 1, 0] }),
                transform: [
                  { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(a) * r] }) },
                  { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(a) * r] }) },
                  { scale: v.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.2, 1.3, 0.6] }) },
                ],
              },
            ]}
          >
            ✦
          </Animated.Text>
        );
      })}
    </View>
  );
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

const ARTS = [VoteArt, CountArt, GenderArt];

/** 제목에서 hi 부분만 금색으로 */
function Title({ text, hi }: { text: string; hi: string }) {
  const at = text.indexOf(hi);
  return (
    <Text style={s.title} accessibilityRole="header">
      {at < 0 ? text : (
        <>
          {text.slice(0, at)}
          <Text style={{ color: C.gold }}>{hi}</Text>
          {text.slice(at + hi.length)}
        </>
      )}
    </Text>
  );
}

/** 처음 켰을 때 한 번 나오는 3장짜리 게임 설명. 홈의 "게임 방법"으로 다시 볼 수 있다. */
export function Onboarding({ onDone }: { onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState(0);
  const enter = useRef(new Animated.Value(0)).current;
  const text = useRef(new Animated.Value(0)).current;
  const halo = useRef(new Animated.Value(0)).current;
  const last = page === COPY.guide.length - 1;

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

  const g = COPY.guide[page];
  const PageArt = ARTS[page];
  return (
    <View style={[StyleSheet.absoluteFill, s.wrap, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 20 }]}>
      <StarField />
      <View style={s.top}>
        <Text style={s.step}>
          <Text style={{ color: C.gold }}>{page + 1}</Text> / {COPY.guide.length}
        </Text>
        {!last && (
          <Pressable testID="guide-skip" onPress={finish} hitSlop={12}>
            <Text style={s.skip}>{COPY.guideSkip}</Text>
          </Pressable>
        )}
      </View>
      <View style={s.body}>
        <View style={s.art}>
          <Animated.View
            pointerEvents="none"
            style={[
              s.halo,
              last && { backgroundColor: C.gold },
              {
                opacity: halo.interpolate({ inputRange: [0, 1], outputRange: [0.14, 0.3] }),
                transform: [{ scale: halo.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.12] }) }],
              },
            ]}
          />
          <Animated.View
            key={page}
            style={{
              opacity: enter.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
              transform: [
                { translateX: enter.interpolate({ inputRange: [0, 1], outputRange: [60, 0] }) },
                { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) },
              ],
            }}
          >
            <PageArt />
          </Animated.View>
        </View>
        <Animated.View
          style={{ alignItems: 'center', opacity: text, transform: [{ translateY: text.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }}
        >
          <Title text={g.title} hi={g.hi} />
          <Text style={s.text}>{g.body}</Text>
          {last && <Text style={s.note}>✦ {COPY.guideNote} ✦</Text>}
        </Animated.View>
      </View>
      <View style={s.bottom}>
        <View style={s.dots}>
          {COPY.guide.map((_, i) => (
            <View key={i} style={[s.dot, i === page && s.dotOn, i < page && s.dotDone]} />
          ))}
        </View>
        <Button
          testID="guide-next"
          kind={last ? 'gold' : 'primary'}
          title={last ? COPY.guideStart : COPY.guideNext}
          onPress={last ? finish : () => setPage(page + 1)}
        />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { backgroundColor: C.bg, paddingHorizontal: 24, zIndex: 90 },
  top: {
    height: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%', maxWidth: 480, alignSelf: 'center',
  },
  step: { fontFamily: DISPLAY_FONT, color: C.sub, fontSize: 18, letterSpacing: 2 },
  skip: { color: C.sub, fontSize: 15, fontWeight: '700' },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', width: '100%', maxWidth: 480, alignSelf: 'center' },
  art: { minHeight: 230, alignItems: 'center', justifyContent: 'center', marginBottom: 26, alignSelf: 'stretch' },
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
  burst: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  spark: { position: 'absolute', color: C.gold, fontSize: 18 },
  title: { color: C.text, fontSize: 30, fontWeight: '900', textAlign: 'center', letterSpacing: -0.6, lineHeight: 38 },
  text: { color: C.sub, fontSize: 16, lineHeight: 25, textAlign: 'center', marginTop: 14, fontWeight: '600' },
  note: { color: C.gold, fontSize: 13, fontWeight: '800', marginTop: 14 },
  bottom: { gap: 18, width: '100%', maxWidth: 480, alignSelf: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.cardBorder },
  dotDone: { backgroundColor: C.accent },
  dotOn: { width: 26, backgroundColor: C.gold },
});
