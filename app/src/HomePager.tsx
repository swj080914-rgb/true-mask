import { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, PanResponder, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import * as Haptics from 'expo-haptics';
import type { Game } from './useGame';
import { C, StarField } from './ui';
import { Burst } from './fx';
import { Page } from './Page';
import { HomeScreen } from './screens/HomeScreen';
import { FinishedScreen } from './screens/FinishedScreen';
import { LastGameTab } from './LastGameTab';

const NATIVE = Platform.OS !== 'web';
/** 화면 중간쯤(너비의 40%)까지 밀면 진동이 오고, 그 상태에서 손을 떼면 끝까지 넘어간다. 그 전에 떼면 제자리로 */
const THRESH = 0.4;

/** 진동 (웹에서는 없음) */
const buzz = {
  // 넘어갈 준비가 됐을 때 (중간 지점을 지남): 또렷한 툭
  arm: () => NATIVE && void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {}),
  // 다시 돌아와서 준비가 풀렸을 때: 가벼운 톡
  disarm: () => NATIVE && void Haptics.selectionAsync().catch(() => {}),
  open: () => NATIVE && void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}),
  close: () => NATIVE && void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}),
};

/**
 * 홈 + 직전 게임 결과를 옆으로 넘기는 두 장짜리 화면.
 * - 홈을 왼쪽으로 밀면(또는 오른쪽 위 탭을 누르면) 직전 게임 결과가 오른쪽에서 따라 들어온다.
 * - 결과 화면을 오른쪽으로 밀거나 "홈으로"·뒤로 가기를 누르면 돌아간다.
 * - 손가락을 그대로 따라오고, 중간쯤 밀면 툭 하고 진동이 온다. 그때 손을 떼면 끝까지 넘어가고, 그 전에 떼면 돌아온다.
 *   홈은 살짝 작아지며 어두워지고, 들어오는 화면 가장자리엔 금빛이 돌고, 도착하면 반짝이가 터진다.
 */
export function HomePager({ game, guideOpen, onShowGuide }: { game: Game; guideOpen: boolean; onShowGuide: () => void }) {
  const { width } = useWindowDimensions();
  const last = game.lastGame;
  const p = useRef(new Animated.Value(0)).current; // 0 = 홈, 1 = 직전 게임
  const at = useRef<0 | 1>(0);
  const crossed = useRef(false);
  const armed = useRef(new Animated.Value(0)).current; // 진동이 온 상태면 1: 가장자리가 밝아진다
  const lastScroll = useRef<ScrollViewInstance>(null);
  const [arrivals, setArrivals] = useState(0); // 도착할 때마다 반짝이

  const settle = (to: 0 | 1, velocity = 0) => {
    const from = at.current;
    at.current = to;
    Animated.spring(p, { toValue: to, velocity, tension: 68, friction: 12, useNativeDriver: NATIVE }).start();
    if (to === from) return;
    if (to === 1) {
      lastScroll.current?.scrollTo({ y: 0, animated: false });
      game.openLast();
      buzz.open();
      setArrivals((n) => n + 1);
    } else {
      game.closeLast();
      buzz.close();
    }
  };

  // 제스처에서 최신 값을 읽기 위해
  const live = useRef({ enabled: false, width, settle });
  live.current = { enabled: !!last && !guideOpen, width, settle };

  const pan = useRef(
    PanResponder.create({
      // 가로로 확실히 밀 때만 잡는다 (세로 스크롤·버튼 누르기는 그대로)
      onMoveShouldSetPanResponderCapture: (_, g) => {
        if (!live.current.enabled) return false;
        const horizontal = Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.8;
        return horizontal && (at.current === 0 ? g.dx < 0 : g.dx > 0);
      },
      onPanResponderGrant: () => {
        p.stopAnimation();
        crossed.current = false;
      },
      onPanResponderMove: (_, g) => {
        const v = Math.min(1, Math.max(0, at.current - g.dx / live.current.width));
        p.setValue(v);
        const over = at.current === 0 ? v > THRESH : v < 1 - THRESH;
        if (over !== crossed.current) {
          crossed.current = over;
          (over ? buzz.arm : buzz.disarm)();
          Animated.spring(armed, { toValue: over ? 1 : 0, friction: 5, tension: 160, useNativeDriver: NATIVE }).start();
        }
      },
      // 진동이 온 상태(중간 지점을 지남)에서 손을 뗐을 때만 넘어간다
      onPanResponderRelease: (_, g) => {
        const to = crossed.current ? ((1 - at.current) as 0 | 1) : at.current;
        crossed.current = false;
        Animated.timing(armed, { toValue: 0, duration: 250, useNativeDriver: NATIVE }).start();
        live.current.settle(to, Math.abs(g.vx));
      },
      onPanResponderTerminate: () => {
        crossed.current = false;
        armed.setValue(0);
        live.current.settle(at.current);
      },
    }),
  ).current;

  // 직전 게임이 사라지면(7일 지남) 홈으로
  useEffect(() => {
    if (!last && at.current === 1) {
      at.current = 0;
      p.setValue(0);
      game.closeLast();
    }
  }, [last, p, game]);

  // 안드로이드 뒤로 가기: 직전 게임 화면이면 홈으로
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (at.current !== 1) return false;
      live.current.settle(0);
      return true;
    });
    return () => sub.remove();
  }, []);

  const homeStyle = {
    transform: [
      { translateX: p.interpolate({ inputRange: [0, 1], outputRange: [0, -width * 0.28] }) },
      { scale: p.interpolate({ inputRange: [0, 1], outputRange: [1, 0.92] }) },
    ],
  };
  const lastStyle = { transform: [{ translateX: p.interpolate({ inputRange: [0, 1], outputRange: [width, 0] }) }] };

  return (
    <View style={{ flex: 1, overflow: 'hidden' }} {...pan.panHandlers}>
      <Animated.View style={[StyleSheet.absoluteFill, homeStyle]}>
        <Page>
          <HomeScreen game={game} onShowGuide={onShowGuide} />
        </Page>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.dim, { opacity: p.interpolate({ inputRange: [0, 1], outputRange: [0, 0.6] }) }]} />
      </Animated.View>

      {last && (
        <Animated.View testID="last-panel" style={[StyleSheet.absoluteFill, s.panel, lastStyle]}>
          <StarField />
          <Page scrollRef={lastScroll}>
            <FinishedScreen
              game={{ ...game, buyOneGame: game.lastBuyOneGame, peek: game.lastPeek }}
              state={last}
              archived
              onClose={() => settle(0)}
            />
          </Page>
          {/* 도착하면 제목 근처에서 반짝이 */}
          <View pointerEvents="none" style={s.burstAt}>
            <Burst trigger={arrivals} radius={130} />
          </View>
          {/* 넘어오는 동안 왼쪽 가장자리에 금빛 */}
          <Animated.View
            pointerEvents="none"
            style={[s.glow, { opacity: p.interpolate({ inputRange: [0, 0.08, 0.85, 1], outputRange: [0, 0.18, 0.18, 0] }) }]}
          />
          {/* 진동이 온 순간: 가장자리가 확 밝아지며 커진다 (손을 떼면 넘어간다는 신호) */}
          <Animated.View
            pointerEvents="none"
            style={[s.armGlow, { opacity: Animated.multiply(armed, p.interpolate({ inputRange: [0, 0.9, 1], outputRange: [0.45, 0.45, 0] })), transform: [{ scaleX: armed.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }] }]}
          />
          <Animated.View
            pointerEvents="none"
            style={[s.edge, { opacity: p.interpolate({ inputRange: [0, 0.08, 0.85, 1], outputRange: [0, 1, 1, 0] }) }]}
          />
        </Animated.View>
      )}

      {last && !guideOpen && (
        <Animated.View
          pointerEvents="box-none"
          style={[
            StyleSheet.absoluteFill,
            {
              // 탭은 들어오는 화면의 손잡이처럼 같이 끌려가다 사라진다
              opacity: p.interpolate({ inputRange: [0, 0.6, 0.9], outputRange: [1, 1, 0] }),
              transform: [{ translateX: p.interpolate({ inputRange: [0, 1], outputRange: [0, -width] }) }],
            },
          ]}
        >
          <LastGameTab onPress={() => settle(1)} dot={last.history.some((h) => h.canPeek)} />
        </Animated.View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  dim: { backgroundColor: '#05030C' },
  panel: { backgroundColor: C.bg },
  edge: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, backgroundColor: C.gold },
  // 가장자리 바깥으로 번지는 금빛 (넘기는 동안에만 보인다)
  glow: { position: 'absolute', left: -18, top: 0, bottom: 0, width: 18, backgroundColor: C.gold },
  armGlow: { position: 'absolute', left: -30, top: 0, bottom: 0, width: 36, backgroundColor: C.gold },
  burstAt: { position: 'absolute', left: 0, right: 0, top: 170, height: 0, alignItems: 'center' },
});
