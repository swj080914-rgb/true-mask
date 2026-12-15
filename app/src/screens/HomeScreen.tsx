import { useEffect, useRef, useState } from 'react';
import { Animated, Image, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Game } from '../useGame';
import { MAX_QUESTIONS, MIN_PLAYERS, MIN_QUESTIONS, type Gender } from '../protocol';
import { Button, C, Card, Character, DISPLAY_FONT, Label, ModeGuide, Segmented } from '../ui';
import { Mascot } from '../Mascot';
import { COPY, PRICE } from '../copy';
import { PURCHASES_AVAILABLE } from '../purchases';
import { GoldMask, GoldMaskHint, GoldMaskIcon, useGoldMaskToggle } from '../GoldMask';

const LOCK_IMG = require('../../assets/lock.png');

/** 자물쇠 그림 + 작은 안내 한 줄 */
function LockHint({ children, style }: { children: string; style?: object }) {
  return (
    <View style={[s.lockRow, style]}>
      <Image source={LOCK_IMG} style={s.lockIcon} resizeMode="contain" />
      <Text style={[s.hint, { marginTop: 0 }]}>{children}</Text>
    </View>
  );
}

const QUESTION_OPTIONS = Array.from({ length: MAX_QUESTIONS - MIN_QUESTIONS + 1 }, (_, i) => {
  const n = MIN_QUESTIONS + i;
  return { value: n, label: `${n}` };
});

/** 첫 화면에서 돌아가며 보여줄 예시 (실제 질문 목록에서 골랐다) */
const TEASERS = [
  { q: '지금 우리 중 한 명 이상에게 끌린다', yes: 3, total: 6 },
  { q: '첫사랑을 아직 못 잊었다', yes: 5, total: 7 },
  { q: '이 방에 있는 사람 중에 이상형이 있다', yes: 4, total: 5 },
  { q: '전 애인에게 미련이 남아 있다', yes: 2, total: 6 },
];

const NATIVE_DRIVER = Platform.OS !== 'web';

/** 질문 하나가 올라오고 → 결과 숫자가 뜨고 → 다음 질문으로 넘어가는 짧은 미리보기 */
function Teaser() {
  const [i, setI] = useState(0);
  const fade = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    fade.setValue(0);
    pop.setValue(0);
    const anim = Animated.sequence([
      Animated.timing(fade, { toValue: 1, duration: 350, useNativeDriver: NATIVE_DRIVER }),
      Animated.delay(700),
      Animated.spring(pop, { toValue: 1, friction: 5, tension: 120, useNativeDriver: NATIVE_DRIVER }),
      Animated.delay(1900),
      Animated.timing(fade, { toValue: 0, duration: 300, useNativeDriver: NATIVE_DRIVER }),
    ]);
    anim.start(({ finished }) => finished && setI((n) => (n + 1) % TEASERS.length));
    return () => anim.stop();
  }, [i, fade, pop]);

  const t = TEASERS[i];
  return (
    <Animated.View
      style={[
        s.teaser,
        { opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] },
      ]}
    >
      <Text style={s.teaserQ} numberOfLines={2}>Q. {t.q}?</Text>
      <Animated.View style={[s.teaserResult, { opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }]}>
        <Text style={s.teaserNum}>{t.yes}</Text>
        <Text style={s.teaserOf}> / {t.total}명이 “예”</Text>
      </Animated.View>
    </Animated.View>
  );
}

export function HomeScreen({ game }: { game: Game }) {
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [nickname, setNickname] = useState('');
  const [gender, setGender] = useState<Gender | null>(null);
  const [count, setCount] = useState(6);
  const [code, setCode] = useState('');

  const ready = nickname.trim().length > 0 && gender !== null;

  const submit = () => {
    if (!gender) return;
    if (tab === 'create') game.createRoom({ nickname: nickname.trim(), gender, questionCount: count });
    else game.joinRoom({ code: code.trim().toUpperCase(), nickname: nickname.trim(), gender });
  };

  return (
    <View style={s.wrap}>
      <View style={s.hero}>
        <Mascot width={170} />
        <Text style={s.title} accessibilityRole="header">TRUE MASK</Text>
        <Text style={s.tagline}>가면을 쓰면, 진심이 나온다</Text>
        <Text style={s.taglineSub}>
          누가 눌렀는지는 아무도 몰라요.{'\n'}몇 명이 “예”라고 했는지만 공개돼요.
        </Text>
        <Teaser />
      </View>

      <Card>
        <Label>닉네임</Label>
        <TextInput
          testID="nickname"
          value={nickname}
          onChangeText={setNickname}
          placeholder="친구들이 알아볼 이름"
          placeholderTextColor={C.sub}
          maxLength={12}
          style={s.input}
        />
        <LockHint style={{ marginBottom: 12 }}>투표 결과엔 이름이 나오지 않아요.</LockHint>

        <Label>성별</Label>
        <Segmented
          options={[
            { value: 'M' as Gender, label: '남자', icon: <Character kind="male" color={C.male} size={64} ring={C.maleDark} />, color: C.male, edge: C.maleDark },
            { value: 'F' as Gender, label: '여자', icon: <Character kind="female" color={C.female} size={64} ring={C.femaleDark} />, color: C.female, edge: C.femaleDark },
          ]}
          value={gender}
          onChange={setGender}
        />
        <View style={{ marginTop: 12 }}>
          <ModeGuide />
        </View>
        <LockHint style={{ marginTop: 10 }}>성별은 다른 사람에게 보이지 않아요.</LockHint>
      </Card>

      <Card style={{ gap: 4 }}>
        <Segmented
          options={[{ value: 'create', label: '방 만들기' }, { value: 'join', label: '코드로 입장' }]}
          value={tab}
          onChange={setTab}
        />
        {tab === 'create' ? (
          <View style={{ marginTop: 12 }}>
            <Label>질문 수</Label>
            <Segmented options={QUESTION_OPTIONS} value={count} onChange={setCount} />
            <Text style={s.hint}>최소 {MIN_PLAYERS}명이 모이면 시작할 수 있어요.</Text>
          </View>
        ) : (
          <View style={{ marginTop: 12 }}>
            <Label>방 코드</Label>
            <TextInput
              testID="code"
              value={code}
              onChangeText={(t) => setCode(t.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())}
              placeholder="ABCDE"
              placeholderTextColor={C.cardBorder}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={5}
              style={[s.input, s.codeInput]}
            />
          </View>
        )}
      </Card>

      <Button
        testID="submit"
        title={tab === 'create' ? '방 만들기' : '입장하기'}
        onPress={submit}
        disabled={!ready || !game.connected || (tab === 'join' && code.length !== 5)}
        loading={game.busy}
      />
      {!game.connected && <Text style={s.offline}>서버에 연결하는 중…</Text>}
      <LifetimeCard game={game} />
    </View>
  );
}

/**
 * 홈 아래쪽 GOLD MASK 버튼: 없으면 회색, 사면 금색.
 * 회색일 때 누르면 아래에서 구매창이 올라온다 (그림 · 가격 · 혜택 목록 · 결제 버튼 · 안내 한 줄).
 * 구매 복원은 구매창이 아니라 GOLD MASK 아래 작은 글씨로 둔다.
 * (앱을 켤 때 이미 산 기록을 확인하므로, 복원은 그걸로 못 찾았을 때만 쓰는 예비 버튼)
 */
function LifetimeCard({ game }: { game: Game }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const toggle = useGoldMaskToggle(game);
  const close = () => setOpen(false);
  const restore = () => {
    setNote(null);
    void game.restoreLifetime().then((ok) => !ok && setNote(COPY.homeRestoreNone));
  };
  return (
    <View style={{ marginTop: 16 }}>
      <GoldMask
        testID="home-gold-mask"
        on={game.lifetime && game.lifetimeOn}
        // 가진 사람은 눌러서 켜고 끈다. 없으면 구매창
        onPress={game.lifetime ? toggle.ask : () => setOpen(true)}
      />
      {game.lifetime && <GoldMaskHint on={game.lifetimeOn} />}
      {!game.lifetime && PURCHASES_AVAILABLE && (
        <Pressable testID="restore" accessibilityRole="button" onPress={restore} hitSlop={8} style={{ alignSelf: 'center' }}>
          <Text style={s.restore}>{COPY.homeRestore}</Text>
        </Pressable>
      )}
      {note && !game.lifetime && <Text style={s.lifeNote}>{note}</Text>}
      {toggle.ui}
      <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
        <Pressable style={s.backdrop} onPress={close}>
          <Pressable style={s.sheet} onPress={() => {}}>
            <View style={s.grip} />
            <View style={{ alignItems: 'center' }}>
              <GoldMaskIcon width={64} />
              <Text style={s.payName}>GOLD MASK</Text>
              <Text testID="home-price" style={s.payPrice}>{PRICE.lifetime}</Text>
            </View>
            <View style={s.benefits}>
              <View style={s.benefitRow}>
                <Text style={s.check}>✓</Text>
                <View style={{ flex: 1 }}>
                  <Text style={s.benefitMain}>{COPY.homeBenefitMain}</Text>
                  <Text style={s.benefitSub}>{COPY.homeBenefitMainSub}</Text>
                </View>
              </View>
              {COPY.homeBenefits.map((b) => (
                <View key={b} style={s.benefitRow}>
                  <Text style={s.check}>✓</Text>
                  <Text style={s.benefit}>{b}</Text>
                </View>
              ))}
            </View>
            {PURCHASES_AVAILABLE ? (
              <>
                <Button
                  testID="home-buy-lifetime"
                  kind="gold"
                  title={COPY.homeLifetimeBuy}
                  onPress={() => void game.buyLifetime().then((ok) => ok && close())}
                  style={{ marginTop: 16 }}
                />
                <LockHint style={{ justifyContent: 'center', marginTop: 12 }}>{COPY.homeLimit}</LockHint>
              </>
            ) : (
              <Text style={s.lifeNote}>{COPY.homeAppOnly}</Text>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 16 },
  hero: { alignItems: 'center', paddingTop: 16, paddingBottom: 4 },
  title: {
    fontFamily: DISPLAY_FONT, color: C.gold, fontSize: 54, marginTop: 2, letterSpacing: 1.5,
    textShadowColor: C.accentDark, textShadowOffset: { width: 0, height: 5 }, textShadowRadius: 0,
  },
  tagline: { color: C.text, fontSize: 22, fontWeight: '900', marginTop: 6, letterSpacing: -0.5 },
  taglineSub: { color: C.sub, fontSize: 14, textAlign: 'center', marginTop: 8, lineHeight: 21 },
  teaser: {
    marginTop: 18, alignSelf: 'stretch', backgroundColor: C.inset, borderRadius: 20, borderWidth: 2,
    borderColor: C.cardBorder, borderStyle: 'dashed', paddingVertical: 14, paddingHorizontal: 16, alignItems: 'center',
    minHeight: 96, justifyContent: 'center',
  },
  teaserQ: { color: C.text, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  teaserResult: { flexDirection: 'row', alignItems: 'baseline', marginTop: 8 },
  teaserNum: { fontFamily: DISPLAY_FONT, color: C.yes, fontSize: 30 },
  teaserOf: { color: C.sub, fontSize: 14, fontWeight: '700' },
  input: {
    backgroundColor: C.inset, color: C.text, fontSize: 17, fontWeight: '700', borderRadius: 14,
    borderWidth: 2, borderColor: C.cardBorder, paddingHorizontal: 14, minHeight: 52, marginBottom: 10,
  },
  codeInput: { fontFamily: DISPLAY_FONT, fontSize: 32, letterSpacing: 10, textAlign: 'center', fontWeight: '400' },
  hint: { color: C.sub, fontSize: 12, marginTop: 10 },
  lockRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  lockIcon: { width: 14, height: 14 * (88 / 76) }, // lock.png 가로 76 / 세로 88
  offline: { color: C.sub, textAlign: 'center' },
  restore: { color: C.sub, fontSize: 12, fontWeight: '700', textAlign: 'center', marginTop: 8, textDecorationLine: 'underline' },
  grip: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: C.cardBorder, marginBottom: 14 },
  payName: { color: C.gold, fontSize: 15, fontWeight: '900', letterSpacing: 2, marginTop: 6 },
  payPrice: { color: C.gold, fontSize: 48, fontWeight: '900', marginTop: 4 },
  benefits: { backgroundColor: C.inset, borderRadius: 16, padding: 16, gap: 10, marginTop: 14 },
  benefitRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  check: { color: C.yes, fontSize: 15, fontWeight: '900', lineHeight: 21 },
  benefitMain: { color: C.text, fontSize: 15, fontWeight: '900', lineHeight: 21 },
  benefitSub: { color: C.sub, fontSize: 12, marginTop: 2 },
  benefit: { color: C.text, fontSize: 14, fontWeight: '700', lineHeight: 21 },
  lifeNote: { color: C.sub, fontSize: 13, textAlign: 'center', marginTop: 6 },
  backdrop: { flex: 1, backgroundColor: 'rgba(5,3,12,0.7)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: C.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: 2, borderColor: C.cardBorder,
    padding: 20, paddingBottom: 32, width: '100%', maxWidth: 480, alignSelf: 'center',
  },
});
