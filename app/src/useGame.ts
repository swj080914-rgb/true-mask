import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import type { Gender, Mode, RoomState } from './protocol';
import * as purchases from './purchases';
import { DEMO_LAST_AVAILABLE, DEMO_ROOM_ID, demoLastGame } from './demoLastGame';

/** 접속 중 표시를 유지하고 상태를 맞추기 위해 이 간격으로 서버에 신호를 보낸다 */
const HEARTBEAT_MS = 8000;
/** 홈에서 연결이 끊겼을 때 이 간격으로 다시 확인한다 (방 안에서는 하트비트가 대신한다) */
const RECONNECT_MS = 3000;
/** 연결 확인용: 아무 자리도 아닌 id. 서버는 "직전 게임 없음"으로 답하고 아무것도 바꾸지 않는다 */
const NOBODY = '00000000-0000-0000-0000-000000000000';
/** 앱이 꺼졌다 켜져도 원래 방으로 돌아가기 위해 폰에 저장해 두는 키 */
const SESSION_KEY = 'truemask.session';
/** 마지막으로 끝까지 한 게임의 내 자리 (참가자 id + 비밀 토큰). 방을 나간 뒤 직전 게임 결과를 다시 볼 때 쓴다 */
const LAST_KEY = 'truemask.lastGame';
/** 오류 알림이 떠 있는 시간 */
const ERROR_MS = 4000;

const saveSession = (s: Session | null) =>
  (s ? AsyncStorage.setItem(SESSION_KEY, JSON.stringify(s)) : AsyncStorage.removeItem(SESSION_KEY)).catch(() => {});

export interface Game {
  /** 앱을 켤 때 저장된 방으로 복귀를 시도하는 중 */
  restoring: boolean;
  connected: boolean;
  state: RoomState | null;
  playerId: string | null;
  error: string | null;
  busy: boolean;
  clearError: () => void;
  createRoom: (p: { nickname: string; gender: Gender; questionCount: number }) => Promise<boolean>;
  joinRoom: (p: { code: string; nickname: string; gender: Gender }) => Promise<boolean>;
  leave: () => void;
  updateSettings: (p: { mode?: Mode; questionCount?: number }) => void;
  /** 이 폰에 평생권이 있는지 (샀는지) */
  lifetime: boolean;
  /** 평생권을 켜 두었는지. 꺼 두면 나도 남녀 섞임을 보지 않는다 (광고는 계속 안 나온다) */
  lifetimeOn: boolean;
  /** GOLD MASK 켜기 / 끄기 (가진 사람만) */
  setLifetimeOn: (on: boolean) => void;
  /** 1회권 구매 → 나만 이번 판 전부 보기 */
  buyOneGame: () => Promise<boolean>;
  /** 평생권 구매 (홈·결과 화면) → 방에 있으면 바로 나에게 적용 */
  buyLifetime: () => Promise<boolean>;
  /** 구매 복원 → 평생권이 있으면 true */
  restoreLifetime: () => Promise<boolean>;
  /** 보상형 광고를 끝까지 본 뒤, 질문 하나를 나만 보기 */
  peek: (idx: number, adToken: string) => Promise<boolean>;
  start: () => void;
  vote: (yes: boolean) => Promise<boolean>;
  forceReveal: () => void;
  next: () => void;
  /** 직전 게임(마지막으로 끝까지 한 게임)의 최종 결과. 서버에 7일 보관. 없으면 null */
  lastGame: RoomState | null;
  /** 홈에서 직전 게임 결과를 보는 중 */
  viewingLast: boolean;
  openLast: () => void;
  closeLast: () => void;
  /** 직전 게임 1회권 (방을 나간 뒤 집에서 사는 경우) */
  lastBuyOneGame: () => Promise<boolean>;
  /** 직전 게임에서 광고 보고 질문 하나 열기 */
  lastPeek: (idx: number, adToken: string) => Promise<boolean>;
}

interface Session {
  playerId: string;
  secret: string; // 이 폰만 아는 토큰. 다른 사람이 내 자리로 투표하는 걸 막는다
  roomId: string;
}

type RpcResult<T> = { ok: true; data: T } | { ok: false };

export function useGame(): Game {
  const sessionRef = useRef<Session | null>(null);
  const stateRef = useRef<RoomState | null>(null);
  const [connected, setConnected] = useState(true);
  const [state, setStateRaw] = useState<RoomState | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  // 글자만이 아니라 객체로 둔다: 같은 오류가 또 나도 새 알림으로 보고 사라지는 시간을 다시 센다
  const [errorToast, setErrorToast] = useState<{ text: string } | null>(null);
  const error = errorToast?.text ?? null;
  const setError = useCallback((text: string | null) => setErrorToast(text === null ? null : { text }), []);
  // 오류 알림은 잠시 뒤 저절로 사라진다 (눌러서 바로 닫을 수도 있다)
  useEffect(() => {
    if (!errorToast) return;
    const t = setTimeout(() => setErrorToast(null), ERROR_MS);
    return () => clearTimeout(t);
  }, [errorToast]);
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [lifetime, setLifetime] = useState(false);
  const [lifetimeOn, setLifetimeOnState] = useState(true);
  /** 서버에 알릴 값: 가졌고 + 켜 두었을 때만 true */
  const lifetimeRef = useRef(false);
  const ownedRef = useRef(false);
  const onRef = useRef(true);
  const lastSeatRef = useRef<{ playerId: string; secret: string } | null>(null);
  const [lastGame, setLastGame] = useState<RoomState | null>(null);
  const [viewingLast, setViewingLast] = useState(false);
  /** 테스트용 샘플 직전 게임에서 연 것들 (서버 없이 이 폰에서만) */
  const demoRef = useRef({ opened: new Set<number>(), oneGame: false, finishedAt: new Date(Date.now() - 2 * 3600_000).toISOString() });

  useEffect(() => {
    void Promise.all([purchases.hasLifetime(), purchases.isLifetimeOn()]).then(([owned, on]) => {
      ownedRef.current = owned;
      onRef.current = on;
      lifetimeRef.current = owned && on;
      setLifetime(owned);
      setLifetimeOnState(on);
      if (owned && on) void claimLifetime();
    });
  }, []);

  /** 같은 방의 더 오래된 상태가 늦게 도착하면 버린다 */
  const applyState = useCallback((s: RoomState | null) => {
    const cur = stateRef.current;
    if (s && cur && s.roomId === cur.roomId && s.version < cur.version) return;
    stateRef.current = s;
    setStateRaw(s);
  }, []);

  const resetToHome = useCallback(() => {
    sessionRef.current = null;
    void saveSession(null);
    setPlayerId(null);
    applyState(null);
  }, [applyState]);

  /** Supabase 함수 호출. 실패하면 알맞은 에러 메시지를 띄운다. */
  const rpc = useCallback(
    async <T>(fn: string, args: Record<string, unknown>, opts: { silent?: boolean } = {}): Promise<RpcResult<T>> => {
      if (!opts.silent) setBusy(true);
      try {
        const { data, error: err } = await supabase.rpc(fn, args);
        if (!err) {
          setConnected(true);
          return { ok: true, data: data as T };
        }
        if (err.hint === 'gone') {
          // 오래 연결이 끊겨 방에서 빠진 경우
          resetToHome();
          setError(err.message);
        } else if (!err.code || /fetch|network/i.test(err.message)) {
          setConnected(false);
          if (!opts.silent) setError('인터넷 연결을 확인해 주세요.');
        } else if (!opts.silent) {
          setConnected(true);
          setError(err.message);
        }
        return { ok: false };
      } catch {
        setConnected(false);
        if (!opts.silent) setError('인터넷 연결을 확인해 주세요.');
        return { ok: false };
      } finally {
        if (!opts.silent) setBusy(false);
      }
    },
    [resetToHome],
  );

  const auth = () => {
    const s = sessionRef.current;
    return s ? { p_player: s.playerId, p_secret: s.secret } : null;
  };

  /** 방 상태를 받아오는 호출 (하트비트 겸용) */
  const sync = useCallback(async () => {
    const s = sessionRef.current;
    if (!s) return;
    const r = await rpc<RoomState>('tm_sync', { p_player: s.playerId, p_secret: s.secret }, { silent: true });
    if (r.ok && sessionRef.current === s) applyState(r.data);
  }, [rpc, applyState]);

  // ── 직전 게임 ──────────────────────────────────────────────
  const lastArgs = () => {
    const seat = lastSeatRef.current;
    return seat
      ? { p_player: seat.playerId, p_secret: seat.secret, p_lifetime: lifetimeRef.current ? purchases.LIFETIME_RECEIPT : null }
      : null;
  };

  /** 직전 게임 결과를 서버에서 받아온다 (7일 지나 사라졌으면 저장도 지운다) */
  const loadLast = useCallback(async () => {
    if (!lastSeatRef.current) {
      try {
        const raw = await AsyncStorage.getItem(LAST_KEY);
        lastSeatRef.current = raw ? JSON.parse(raw) : null;
      } catch {
        lastSeatRef.current = null;
      }
    }
    const seat = lastSeatRef.current;
    const args = lastArgs();
    if (!seat || !args) return setLastGame(demoOrNull());
    const r = await rpc<RoomState | null>('tm_last_game', args, { silent: true });
    if (!r.ok || lastSeatRef.current !== seat) return;
    setLastGame(r.data ?? demoOrNull());
    if (!r.data) {
      lastSeatRef.current = null;
      if (!DEMO_LAST_AVAILABLE) setViewingLast(false);
      void AsyncStorage.removeItem(LAST_KEY).catch(() => {});
    }
  }, [rpc]);

  /** 테스트 빌드에서 진짜 직전 게임이 없으면 샘플을 보여준다 (정식 빌드에서는 null) */
  const demoOrNull = () => {
    if (!DEMO_LAST_AVAILABLE) return null;
    const d = demoRef.current;
    const pass = lifetimeRef.current ? 'lifetime' : d.oneGame ? 'oneGame' : null;
    return demoLastGame(d.opened, pass, d.finishedAt);
  };
  const isDemo = (g: RoomState | null) => g?.roomId === DEMO_ROOM_ID;

  /** 직전 게임 결제·광고 호출 */
  const lastAct = async (fn: string, extra: Record<string, unknown>) => {
    const args = lastArgs();
    const g = lastGame;
    if (isDemo(g)) {
      // 서버와 같이 광고는 한 판에 1개만
      if (fn === 'tm_last_peek' && demoRef.current.opened.size === 0) demoRef.current.opened.add(extra.p_idx as number);
      setLastGame(demoOrNull());
      return true;
    }
    if (!args || !g) return false;
    const r = await rpc<RoomState>(fn, { ...args, p_archive: g.roomId, ...extra });
    if (r.ok) setLastGame(r.data);
    return r.ok;
  };

  /** 방 상태를 바꾸는 호출. 결과로 새 상태를 받아 바로 반영한다. */
  const act = async (fn: string, extra: Record<string, unknown> = {}) => {
    const a = auth();
    if (!a) return false;
    const r = await rpc<RoomState>(fn, { ...a, ...extra });
    if (r.ok) applyState(r.data);
    return r.ok;
  };

  /** 평생권이 있으면 지금 방에 알린다 (나에게만 혼성 게임의 남녀 섞임이 보인다. 다른 사람은 모름) */
  const claimLifetime = async () => {
    const a = auth();
    if (!a || !lifetimeRef.current) return;
    const r = await rpc<RoomState>('tm_claim_lifetime', { ...a, p_receipt: purchases.LIFETIME_RECEIPT }, { silent: true });
    if (r.ok) applyState(r.data);
  };

  // 앱을 켤 때: 저장된 방이 있으면 그 방으로 바로 복귀
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(SESSION_KEY);
        const saved: Session | null = raw ? JSON.parse(raw) : null;
        if (saved && !cancelled && !sessionRef.current) {
          sessionRef.current = saved;
          setPlayerId(saved.playerId);
          const r = await rpc<RoomState>('tm_sync', { p_player: saved.playerId, p_secret: saved.secret }, { silent: true });
          if (cancelled) return;
          if (r.ok && sessionRef.current === saved) {
            applyState(r.data);
            void claimLifetime();
          } else if (!r.ok && sessionRef.current === saved && !stateRef.current) {
            // 인터넷이 없어 확인을 못 한 경우: 처음 화면으로 두되 저장은 지우지 않아 다음에 다시 시도
            sessionRef.current = null;
            setPlayerId(null);
          }
        }
      } catch {
        // 저장소를 못 읽으면 처음 화면에서 시작
      } finally {
        if (!cancelled) setRestoring(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [rpc, applyState]);

  const roomId = state?.roomId;

  // 방에 있는 동안: Realtime 신호 구독 + 하트비트 + 앱 복귀 시 즉시 동기화
  useEffect(() => {
    if (!roomId) return;
    const channel = supabase
      .channel(`tm-room-${roomId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tm_room_signals', filter: `room_id=eq.${roomId}` },
        () => void sync(),
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void sync(); // 구독 직전에 놓친 변경이 있을 수 있으니 한 번 맞춤
      });
    const timer = setInterval(() => void sync(), HEARTBEAT_MS);
    const appState = AppState.addEventListener('change', (st) => {
      if (st === 'active') void sync();
    });
    return () => {
      clearInterval(timer);
      appState.remove();
      void supabase.removeChannel(channel);
    };
  }, [roomId, sync]);

  // 게임이 끝나면 내 자리를 기억해 둔다 (방을 나간 뒤에도 직전 게임 결과를 다시 볼 수 있게)
  const finishedRoom = state?.phase === 'finished' ? state.roomId : null;
  useEffect(() => {
    const s = sessionRef.current;
    if (!finishedRoom || !s) return;
    const seat = { playerId: s.playerId, secret: s.secret };
    lastSeatRef.current = seat;
    void AsyncStorage.setItem(LAST_KEY, JSON.stringify(seat)).catch(() => {});
  }, [finishedRoom]);

  // 홈에 있을 때, 그리고 GOLD MASK를 사거나 켜고 끌 때 직전 게임 결과를 다시 받아온다
  const atHome = !restoring && !state;
  useEffect(() => {
    if (atHome && connected) void loadLast();
  }, [atHome, connected, lifetime, lifetimeOn, loadLast]);

  // 홈에서 연결이 끊겼으면 돌아올 때까지 다시 확인한다 (안 그러면 "방 만들기"가 계속 눌리지 않는다).
  // 인터넷 없이 앱을 켜서 원래 방으로 못 돌아간 경우엔, 연결되는 대로 그 방으로 복귀한다.
  useEffect(() => {
    if (!atHome || connected) return;
    let stopped = false;
    let checking = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        const raw = await AsyncStorage.getItem(SESSION_KEY).catch(() => null);
        const saved: Session | null = raw ? JSON.parse(raw) : null;
        if (stopped) return;
        if (!saved) {
          await rpc('tm_last_game', { p_player: NOBODY, p_secret: NOBODY, p_lifetime: null }, { silent: true });
          return;
        }
        const r = await rpc<RoomState>('tm_sync', { p_player: saved.playerId, p_secret: saved.secret }, { silent: true });
        if (r.ok && !sessionRef.current) {
          sessionRef.current = saved;
          setPlayerId(saved.playerId);
          applyState(r.data);
          void claimLifetime();
        }
      } finally {
        checking = false;
      }
    };
    const timer = setInterval(() => void check(), RECONNECT_MS);
    const appState = AppState.addEventListener('change', (st) => {
      if (st === 'active') void check();
    });
    return () => {
      stopped = true;
      clearInterval(timer);
      appState.remove();
    };
  }, [atHome, connected, rpc, applyState]);

  const enter = (r: RpcResult<{ playerId: string; secret: string; state: RoomState; error?: string }>) => {
    if (!r.ok) return false;
    if (r.data.error) {
      setError(r.data.error);
      return false;
    }
    sessionRef.current = { playerId: r.data.playerId, secret: r.data.secret, roomId: r.data.state.roomId };
    void saveSession(sessionRef.current);
    setPlayerId(r.data.playerId);
    stateRef.current = null;
    setViewingLast(false);
    applyState(r.data.state);
    void claimLifetime();
    return true;
  };

  return {
    restoring,
    connected,
    state,
    playerId,
    error,
    busy,
    clearError: () => setError(null),
    createRoom: async (p) =>
      enter(
        await rpc('tm_create_room', {
          p_nickname: p.nickname,
          p_gender: p.gender,
          p_mode: 'mixed', // 실제 모드는 서버가 게임 시작 때 참가자 성별로 정한다 (예전 서버와의 호환용 값)
          p_question_count: p.questionCount,
        }),
      ),
    joinRoom: async (p) =>
      enter(await rpc('tm_join_room', { p_code: p.code, p_nickname: p.nickname, p_gender: p.gender })),
    leave: () => {
      const a = auth();
      resetToHome();
      if (a) void rpc('tm_leave', a, { silent: true });
    },
    updateSettings: (p) =>
      void act('tm_update_settings', { p_mode: p.mode ?? null, p_question_count: p.questionCount ?? null }),
    lifetime,
    buyOneGame: async () => {
      // 결제창을 띄우기 직전에 최신 상태를 확인: 이미 열려 있거나 막혔으면 결제하지 않는다
      await sync();
      if (stateRef.current?.purchase !== 'open') return false;
      const receipt = await purchases.buyOneGame();
      return receipt ? act('tm_unlock_premium', { p_receipt: receipt }) : false;
    },
    lifetimeOn,
    setLifetimeOn: (on) => {
      if (!ownedRef.current) return;
      onRef.current = on;
      lifetimeRef.current = on;
      setLifetimeOnState(on);
      void purchases.saveLifetimeOn(on);
      if (on) void claimLifetime();
      else if (auth()) void act('tm_release_lifetime');
    },
    buyLifetime: async () => {
      if (!(await purchases.buyLifetime())) return false;
      // 새로 사면 켜진 상태로 시작
      ownedRef.current = true;
      onRef.current = true;
      void purchases.saveLifetimeOn(true);
      setLifetimeOnState(true);
      lifetimeRef.current = true;
      setLifetime(true);
      const a = auth();
      return a ? act('tm_claim_lifetime', { p_receipt: purchases.LIFETIME_RECEIPT }) : true;
    },
    restoreLifetime: async () => {
      const v = await purchases.restoreLifetime();
      if (v) {
        ownedRef.current = true;
        lifetimeRef.current = onRef.current;
        setLifetime(true);
        void claimLifetime();
      }
      return v;
    },
    peek: (idx, adToken) => act('tm_peek', { p_idx: idx, p_ad: adToken }),
    start: () => void act('tm_start'),
    vote: (yes) => act('tm_vote', { p_yes: yes }),
    forceReveal: () => void act('tm_force_reveal'),
    next: () => void act('tm_next'),
    lastGame,
    viewingLast,
    openLast: () => setViewingLast(true),
    closeLast: () => setViewingLast(false),
    lastBuyOneGame: async () => {
      // 결제창을 띄우기 직전에 최신 상태를 확인: 이미 열려 있거나 막혔으면 결제하지 않는다
      if (isDemo(lastGame)) {
        if (lastGame?.purchase !== 'open' || !(await purchases.buyOneGame())) return false;
        demoRef.current.oneGame = true;
        setLastGame(demoOrNull());
        return true;
      }
      const args = lastArgs();
      if (!args || !lastGame) return false;
      const r = await rpc<RoomState | null>('tm_last_game', args);
      if (!r.ok || !r.data) return false;
      setLastGame(r.data);
      if (r.data.purchase !== 'open') return false;
      const receipt = await purchases.buyOneGame();
      return receipt ? lastAct('tm_last_unlock', { p_receipt: receipt }) : false;
    },
    lastPeek: (idx, adToken) => lastAct('tm_last_peek', { p_idx: idx, p_ad: adToken }),
  };
}
