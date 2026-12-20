import { useCallback, useEffect, useRef, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { Animated, Easing, KeyboardAvoidingView, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useFonts, LilitaOne_400Regular } from '@expo-google-fonts/lilita-one';
import { useGame } from './src/useGame';
import { C, StarField } from './src/ui';
import { HomeScreen } from './src/screens/HomeScreen';
import { LobbyScreen } from './src/screens/LobbyScreen';
import { GameScreen } from './src/screens/GameScreen';
import { FinishedScreen } from './src/screens/FinishedScreen';
import { Intro } from './src/Intro';
import { Onboarding, shouldShowGuide } from './src/Onboarding';
import { BannerAd } from './src/BannerAd';
import { LastGameTab } from './src/LastGameTab';
import { ADS_AVAILABLE } from './src/purchases';
import { COPY } from './src/copy';
import type { RoomState } from './src/protocol';

// 웹: 한글이 단어 중간에서 줄바꿈되지 않게 (예: "서운 / 한"). 너무 긴 단어만 어쩔 수 없이 자른다.
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const st = document.createElement('style');
  st.textContent = '*{word-break:keep-all;overflow-wrap:anywhere}';
  document.head.appendChild(st);
}

// 폰트와 저장된 방 확인이 끝날 때까지 폰의 로딩 화면(스플래시)을 유지한다
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function App() {
  const game = useGame();
  // 폰트가 늦게 오거나 실패해도 앱은 시스템 글꼴로 바로 뜬다
  const [fontsLoaded, fontError] = useFonts({ LilitaOne_400Regular });
  const { state } = game;
  const isHost = !!state && state.players.some((p) => p.id === game.playerId && p.isHost);
  // 처음 켠 폰이면 게임 설명을 보여준다 (확인이 끝날 때까지 로딩 화면 유지)
  const [guide, setGuide] = useState<boolean | null>(null);
  useEffect(() => {
    void shouldShowGuide().then(setGuide);
  }, []);
  const closeGuide = useCallback(() => setGuide(false), []);
  const showGuide = useCallback(() => setGuide(true), []);
  const ready = (fontsLoaded || !!fontError) && !game.restoring && guide !== null;
  const [introDone, setIntroDone] = useState(false);
  const finishIntro = useCallback(() => setIntroDone(true), []);

  // 방 상태가 바뀔 때 알려줄 것: 방장이 나에게 넘어옴 / 인원이 줄어 게임이 멈추고 대기실로 돌아감
  const [notice, setNotice] = useState<string | null>(null);
  const prevRef = useRef<RoomState | null>(null);
  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = state;
    if (!prev || !state || prev.roomId !== state.roomId) return;
    const hostOf = (s: RoomState) => s.players.find((p) => p.isHost)?.id;
    if (prev.phase !== 'lobby' && prev.phase !== 'finished' && state.phase === 'lobby') {
      setNotice(COPY.noticeBackToLobby);
    } else if (hostOf(prev) !== game.playerId && hostOf(state) === game.playerId) {
      setNotice(COPY.noticeNowHost);
    }
  }, [state, game.playerId]);

  // 직전 게임 결과: 홈을 오른쪽으로 밀면(또는 왼쪽 탭을 누르면) 왼쪽에서 들어오고, 왼쪽으로 밀면 홈으로 돌아간다
  const { width } = useWindowDimensions();
  const slide = useRef(new Animated.Value(0)).current;
  const onHome = ready && !state && !game.viewingLast;
  const onLast = ready && !state && game.viewingLast && !!game.lastGame;
  const NATIVE = Platform.OS !== 'web';
  const openLast = () => {
    slide.setValue(-width);
    game.openLast();
    Animated.timing(slide, { toValue: 0, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
  };
  const closeLast = () => {
    Animated.timing(slide, { toValue: -width, duration: 220, easing: Easing.in(Easing.cubic), useNativeDriver: NATIVE }).start(() => {
      game.closeLast();
      slide.setValue(0);
    });
  };
  // 화면이 바뀌면(홈 ↔ 직전 게임, 대기실 → 게임 …) 맨 위부터 보여준다
  const scrollRef = useRef<ScrollViewInstance>(null);
  const screenKey = `${onLast}-${state?.phase ?? 'home'}`;
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [screenKey]);
  const swipe = useRef({ canOpen: false, canClose: false, open: () => {}, close: () => {} });
  swipe.current = { canOpen: onHome && !!game.lastGame && !guide, canClose: onLast, open: openLast, close: closeLast };
  const pan = useRef(
    PanResponder.create({
      // 가로로 확실히 밀 때만 잡는다 (세로 스크롤·버튼 누르기는 그대로)
      onMoveShouldSetPanResponderCapture: (_, g) => {
        const sw = swipe.current;
        const horizontal = Math.abs(g.dx) > 16 && Math.abs(g.dx) > Math.abs(g.dy) * 2;
        return horizontal && ((sw.canOpen && g.dx > 0) || (sw.canClose && g.dx < 0));
      },
      onPanResponderMove: (_, g) => {
        // 손가락을 조금 따라오게 해서 밀리는 느낌을 준다
        if (swipe.current.canOpen) slide.setValue(Math.max(0, g.dx) * 0.25);
        else if (swipe.current.canClose) slide.setValue(Math.min(0, g.dx));
      },
      onPanResponderRelease: (_, g) => {
        const sw = swipe.current;
        if (sw.canOpen && g.dx > 70) return sw.open();
        if (sw.canClose && g.dx < -70) return sw.close();
        Animated.spring(slide, { toValue: 0, useNativeDriver: NATIVE }).start();
      },
      onPanResponderTerminate: () => Animated.spring(slide, { toValue: 0, useNativeDriver: NATIVE }).start(),
    }),
  ).current;

  // 준비되면 정지된 로딩 화면을 내리고, 그 자리에서 Intro 가 이어서 윙크한다
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  // 화면은 서버가 보내주는 방 상태(phase)를 그대로 따라간다
  let screen;
  if (!ready) screen = null;
  else if (!state && game.viewingLast && game.lastGame) {
    // 직전 게임 결과: 같은 최종 결과 화면을 쓰되, 결제·광고는 보관본으로 보낸다
    screen = (
      <FinishedScreen
        game={{ ...game, buyOneGame: game.lastBuyOneGame, peek: game.lastPeek }}
        state={game.lastGame}
        archived
        onClose={closeLast}
      />
    );
  } else if (!state) screen = <HomeScreen game={game} onShowGuide={showGuide} />;
  else if (state.phase === 'lobby') screen = <LobbyScreen game={game} state={state} isHost={isHost} />;
  else if (state.phase === 'finished') screen = <FinishedScreen game={game} state={state} />;
  else screen = <GameScreen game={game} state={state} isHost={isHost} />;

  // 배너는 홈 · 대기실 · 최종 결과에만 (투표·결과 공개 중에는 없음). GOLD MASK면 광고 제거.
  const showBanner = ready && ADS_AVAILABLE && !game.lifetime && (!state || state.phase === 'lobby' || state.phase === 'finished');

  return (
    <SafeAreaProvider>
      <SafeAreaView style={s.root}>
        <StarField />
        <StatusBar style="light" />
        {state && !game.connected && (
          <View style={s.banner}>
            <Text style={s.bannerText}>연결이 끊겼어요. 다시 연결하는 중…</Text>
          </View>
        )}
        <Animated.View style={{ flex: 1, transform: [{ translateX: slide }] }} {...pan.panHandlers}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView ref={scrollRef} contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
              <View style={s.inner}>{screen}</View>
            </ScrollView>
          </KeyboardAvoidingView>
        </Animated.View>
        {onHome && game.lastGame && !guide && (
          <LastGameTab onPress={openLast} dot={game.lastGame.history.some((h) => h.canPeek)} />
        )}
        {showBanner && <BannerAd />}
        {notice && !game.error && <Notice key={notice} text={notice} onDone={() => setNotice(null)} />}
        {game.error && (
          <Pressable testID="error" style={s.toast} onPress={game.clearError}>
            <Text style={s.toastText}>{game.error}</Text>
            <Text style={s.toastClose}>닫기</Text>
          </Pressable>
        )}
      </SafeAreaView>
      {/* 게임 설명: 홈에서만 (저장된 방으로 바로 돌아온 경우엔 건너뜀) */}
      {ready && guide && !state && <Onboarding onDone={closeGuide} />}
      {/* 안전 영역 밖, 화면 전체 기준으로 가운데: 폰 로딩 화면과 같은 자리 */}
      {!introDone && <Intro ready={ready} onDone={finishIntro} />}
    </SafeAreaProvider>
  );
}

/** 위에서 한 번 내려왔다가 잠시 뒤 다시 올라가며 사라지는 알림. 누르면 바로 올라간다. */
function Notice({ text, onDone }: { text: string; onDone: () => void }) {
  const y = useRef(new Animated.Value(0)).current; // 0 = 화면 위 밖, 1 = 내려온 자리
  const leaving = useRef(false);
  const leave = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    Animated.timing(y, { toValue: 0, duration: 280, useNativeDriver: Platform.OS !== 'web' }).start(() => onDone());
  }, [y, onDone]);
  useEffect(() => {
    Animated.spring(y, { toValue: 1, friction: 8, tension: 70, useNativeDriver: Platform.OS !== 'web' }).start();
    const t = setTimeout(leave, 2200); // 내려오는 데 0.2초 + 2초 머무름
    return () => clearTimeout(t);
  }, [y, leave]);
  return (
    <Animated.View
      style={[s.notice, { opacity: y, transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [-140, 0] }) }] }]}
    >
      <Pressable testID="notice" onPress={leave}>
        <Text style={s.noticeText}>{text}</Text>
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  scroll: { flexGrow: 1, padding: 16, paddingBottom: 40 },
  inner: { width: '100%', maxWidth: 480, alignSelf: 'center' },
  banner: { backgroundColor: C.accentDark, padding: 8 },
  bannerText: { color: C.text, textAlign: 'center', fontSize: 13 },
  toast: {
    position: 'absolute', left: 16, right: 16, bottom: 74, backgroundColor: C.danger, borderRadius: 16, borderBottomWidth: 4, borderBottomColor: C.noDark,
    padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10,
  },
  toastText: { color: '#fff', flex: 1, fontWeight: '600' },
  notice: {
    position: 'absolute', left: 16, right: 16, top: 12, backgroundColor: C.card, borderRadius: 16, borderWidth: 2,
    borderColor: C.gold, paddingVertical: 14, paddingHorizontal: 16, alignItems: 'center',
  },
  noticeText: { color: C.text, fontWeight: '800', fontSize: 15, textAlign: 'center', lineHeight: 22 },
  toastClose: { color: '#fff', opacity: 0.8 },
});
