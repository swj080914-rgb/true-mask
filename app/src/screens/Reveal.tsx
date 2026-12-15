import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import type { QuestionResult } from '../protocol';
import { C, Card, DISPLAY_FONT } from '../ui';
import { MaskIcon, Mascot } from '../Mascot';
import { COPY } from '../copy';
import { Burst } from '../fx';

const STEP_MS = 1000; // 카운트다운 한 칸 (3 · 2 · 1 을 실제 1초씩)
const COUNT_MS = 1400; // 숫자 올라가는 시간

/**
 * 결과를 바로 보여주지 않고 뜸을 들인다.
 * 1) 가면이 덜덜 떨면서 3 · 2 · 1
 * 2) 숫자가 0부터 올라가며 막대가 찬다
 * 3) 다 끝나면 onDone (그때 "다음 질문" 버튼과 남녀 인원이 나온다)
 */
export function Reveal({ result, onDone }: { result: QuestionResult; onDone: () => void }) {
  const [step, setStep] = useState<3 | 2 | 1 | 0>(3);
  const pop = useRef(new Animated.Value(0)).current;
  const shake = useRef(new Animated.Value(0)).current;
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => {
        if (alive && reduce) {
          setStep(0);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // 가면 덜덜
  useEffect(() => {
    if (step === 0) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shake, { toValue: 1, duration: 60, useNativeDriver: true }),
        Animated.timing(shake, { toValue: -1, duration: 120, useNativeDriver: true }),
        Animated.timing(shake, { toValue: 0, duration: 60, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [step === 0, shake]);

  // 3 → 2 → 1 → 0
  useEffect(() => {
    if (step === 0) return;
    pop.setValue(0);
    Animated.spring(pop, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }).start();
    const t = setTimeout(() => setStep((s) => (s - 1) as 3 | 2 | 1 | 0), STEP_MS);
    return () => clearTimeout(t);
  }, [step, pop]);

  if (step > 0) {
    const scale = pop.interpolate({ inputRange: [0, 1], outputRange: [1.8, 1] });
    const rotate = shake.interpolate({ inputRange: [-1, 1], outputRange: ['-6deg', '6deg'] });
    return (
      <Card style={s.drum}>
        <Animated.View style={{ transform: [{ rotate }] }}>
          <Mascot width={110} expression="blink" animated={false} />
        </Animated.View>
        <Animated.Text testID="countdown" style={[s.count, { opacity: pop, transform: [{ scale }] }]}>
          {step}
        </Animated.Text>
        <Text style={s.drumText}>{result.masked ? COPY.maskedDrum : '두구두구… 몇 명이 “예”라고 했을까?'}</Text>
      </Card>
    );
  }
  if (result.masked) return <MaskedReveal result={result} onDone={() => done.current()} />;
  return <CountUp result={result} onDone={() => done.current()} />;
}

/** 숫자를 숨기는 질문: 문구 하나가 툭 튀어나온다 */
function MaskedReveal({ result, onDone }: { result: QuestionResult; onDone: () => void }) {
  const pop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(pop, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }).start(() => onDone());
  }, []);
  const scale = pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] });
  return (
    <Animated.View style={{ opacity: pop, transform: [{ scale }] }}>
      <MaskedResult result={result} />
    </Animated.View>
  );
}

/** 숫자 없이 "누군가는 거짓말을 했다 / 모두 솔직했다"만 보여준다 */
export function MaskedResult({ result, compact }: { result: QuestionResult; compact?: boolean }) {
  const lied = result.yes > 0;
  const text = lied ? COPY.maskedYes : COPY.maskedNo;
  const h = compact ? 20 : 30; // 그림 높이 (글자 크기에 맞춤)
  // 글자 앞에 붙는 그림: 두리번거리는 눈 / 살짝 기울여 웃는 가면
  const icon = lied ? (
    <Image source={EYES} style={{ width: h * EYES_RATIO, height: h }} resizeMode="contain" />
  ) : (
    <View style={{ transform: [{ rotate: '-14deg' }] }}>
      <MaskIcon width={h * 1.5} />
    </View>
  );
  return (
    <Card style={compact ? undefined : { alignItems: 'center', paddingVertical: 26 }}>
      {compact && <Text style={s.histQ}>{result.question}</Text>}
      <Text
        testID="masked-result"
        // 같은 색 그림자를 살짝 입혀 획을 더 두껍게 (한글 기본 글꼴은 900보다 굵어지지 않는다)
        style={[s.masked, compact && s.maskedCompact, { color: lied ? C.gold : C.yes, textShadowColor: lied ? C.gold : C.yes }]}
      >
        <View style={[s.inlineIcon, compact && s.inlineIconCompact]}>{icon}</View>
        {text}
      </Text>
    </Card>
  );
}

const EYES = require('../../assets/eyes.png');
const EYES_RATIO = 132 / 59; // eyes.png 의 가로 / 세로

/** 숫자가 0부터 올라가고 막대가 차오른다 */
function CountUp({ result, onDone }: { result: QuestionResult; onDone: () => void }) {
  const v = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(0);
  const [landed, setLanded] = useState(false);

  useEffect(() => {
    const id = v.addListener(({ value }) => setShown(Math.round(value)));
    Animated.sequence([
      Animated.timing(v, {
        toValue: result.yes,
        duration: result.yes === 0 ? 300 : COUNT_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(pop, { toValue: 0, duration: 0, useNativeDriver: false }),
    ]).start(() => {
      setLanded(true); // 숫자가 멈추는 순간 반짝이가 터지고 카드가 빛난다
      Animated.spring(pop, { toValue: 1, friction: 3, tension: 140, useNativeDriver: false }).start(() => onDone());
    });
    return () => v.removeListener(id);
  }, []);

  const width = v.interpolate({
    inputRange: [0, Math.max(1, result.total)],
    outputRange: ['0%', '100%'],
    extrapolate: 'clamp',
  });
  const scale = pop.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.25, 1] });

  return (
    <Card style={[{ alignItems: 'center' }, landed && { borderColor: C.yes }]}>
      {landed && result.yes > 0 && <Burst trigger={landed} radius={130} />}
      <Animated.Text testID="yes-count" style={[s.big, { transform: [{ scale }] }]}>
        <Text style={{ color: C.yes }}>{shown}</Text>
        <Text style={s.unit}>명</Text>
      </Animated.Text>
      <Text style={s.sub}>{result.total}명 중 “예”라고 답한 사람</Text>
      <View style={s.bar}>
        <Animated.View style={[s.barFill, { width }]} />
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  drum: { alignItems: 'center', paddingVertical: 22, borderColor: C.gold },
  count: { fontFamily: DISPLAY_FONT, color: C.gold, fontSize: 84, lineHeight: 92, marginTop: 4 },
  drumText: { color: C.sub, fontSize: 15, fontWeight: '700', marginTop: 4 },
  big: { fontFamily: DISPLAY_FONT, fontSize: 88, lineHeight: 96 },
  unit: { color: C.text, fontSize: 28, fontWeight: '900' },
  sub: { color: C.sub, fontSize: 14, textAlign: 'center', marginTop: 6 },
  bar: { height: 14, backgroundColor: C.inset, borderRadius: 7, alignSelf: 'stretch', marginTop: 14, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: C.yes, borderRadius: 7 },
  masked: { fontSize: 27, fontWeight: '900', textAlign: 'center', lineHeight: 38, textShadowRadius: 1.2, textShadowOffset: { width: 0, height: 0 } },
  maskedCompact: { fontSize: 18, lineHeight: 26, textAlign: 'left', marginTop: 6, textShadowRadius: 0.8 },
  inlineIcon: { marginRight: 8, transform: [{ translateY: 7 }] },
  inlineIconCompact: { marginRight: 6, transform: [{ translateY: 4 }] },
  histQ: { color: C.text, fontSize: 15, fontWeight: '700', lineHeight: 21 },
});
