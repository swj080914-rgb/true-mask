import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Button, C, Character, StarField, avatarColor } from './ui';
import { Mascot } from './Mascot';
import { COPY } from './copy';

const SEEN_KEY = 'truemask.guideSeen';

/** 처음 켠 폰인지 (게임 설명을 아직 안 봤는지). 저장소를 못 읽으면 보여주지 않는다 */
export async function shouldShowGuide(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(SEEN_KEY)) !== '1';
  } catch {
    return false;
  }
}

const NATIVE = Platform.OS !== 'web';

/** 장마다 위쪽 그림 */
function Art({ page }: { page: number }) {
  if (page === 0) {
    return (
      <View style={s.row}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={{ marginLeft: i ? -12 : 0 }}>
            <Character kind="anon" color={avatarColor(i)} size={70} bg={C.inset} ring={C.bg} />
          </View>
        ))}
      </View>
    );
  }
  if (page === 1) {
    return (
      <View style={s.row}>
        <View style={[s.pill, { backgroundColor: C.yes, borderBottomColor: C.yesDark }]}>
          <Text style={[s.pillText, { color: '#03251A' }]}>예</Text>
        </View>
        <View style={[s.pill, { backgroundColor: C.no, borderBottomColor: C.noDark }]}>
          <Text style={s.pillText}>아니오</Text>
        </View>
      </View>
    );
  }
  return <Mascot width={190} />;
}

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
          <Art page={page} />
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
  art: { height: 150, alignItems: 'center', justifyContent: 'center', marginBottom: 28 },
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
