import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import type { QuestionResult } from '../protocol';
import { C, Card, DISPLAY_FONT } from '../ui';
import { MaskIcon, Mascot } from '../Mascot';
import { COPY } from '../copy';
import { Burst } from '../fx';

const DRUM_MS = 2000; // 두구두구 하는 시간
const COUNT_MS = 1400; // 숫자 올라가는 시간

/**
 * 결과를 바로 보여주지 않고 뜸을 들인다 (게임 방법 2장 미리보기와 같은 연출).
 * 1) 카드가 덜덜 떨리며 "두구두구…"
 * 2) 숫자가 0부터 올라가며 막대가 찬다
 * 3) 다 끝나면 onDone (그때 "다음 질문" 버튼이 나온다)
 */
export function Reveal({ result, onDone }: { result: QuestionResult; onDone: () => void }) {
  const [drumming, setDrumming] = useState(true);
  const shake = useRef(new Animated.Value(0)).current;
  const beat = useRef(new Animated.Value(0)).current;
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => {
        if (alive && reduce) setDrumming(false);
      })
      .catch(() => {});
    const t = setTimeout(() => alive && setDrumming(false), DRUM_MS);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, []);

  // 카드 덜덜 + 글자 쿵쿵
  useEffect(() => {
    if (!drumming) return;
    const loop = Animated.parallel([
      Animated.loop(
        Animated.sequence([
          Animated.timing(shake, { toValue: 1, duration: 60, useNativeDriver: true }),
          Animated.timing(shake, { toValue: -1, duration: 60, useNativeDriver: true }),
        ]),
      ),
      Animated.loop(
        Animated.sequence([
          Animated.timing(beat, { toValue: 1, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(beat, { toValue: 0, duration: 180, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        ]),
      ),
    ]);
    loop.start();
    return () => {
      loop.stop();
      shake.setValue(0);
    };
  }, [drumming, shake, beat]);

  if (drumming) {
    const translateX = shake.interpolate({ inputRange: [-1, 1], outputRange: [-5, 5] });
    const rotate = shake.interpolate({ inputRange: [-1, 1], outputRange: ['-1.5deg', '1.5deg'] });
    const scale = beat.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] });
    return (
      <Animated.View style={{ transform: [{ translateX }, { rotate }] }}>
        <Card style={s.drum}>
          <Mascot width={96} expression="blink" animated={false} />
          <Animated.Text testID="drumroll" style={[s.drumBig, { transform: [{ scale }] }]}>
            {COPY.guideDrum}
          </Animated.Text>
          <Text style={s.drumText}>{result.masked ? COPY.maskedDrumSub : '몇 명이 “예”라고 했을까?'}</Text>
        </Card>
      </Animated.View>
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
  drumBig: { color: C.gold, fontSize: 34, fontWeight: '900', lineHeight: 44, marginTop: 8 },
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
