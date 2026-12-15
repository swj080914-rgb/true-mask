import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import type { Gender, Mode, PastGame, RoomState } from './protocol';
import * as purchases from './purchases';

/** 접속 중 표시를 유지하고 상태를 맞추기 위해 이 간격으로 서버에 신호를 보낸다 */
const HEARTBEAT_MS = 8000;
/** 앱이 꺼졌다 켜져도 원래 방으로 돌아가기 위해 폰에 저장해 두는 키 */
const SESSION_KEY = 'truemask.session';

/** 마지막으로 끝난 게임의 내 자리 (방을 나가도 홈에서 결과를 다시 보고 결제하기 위해) */
const LAST_GAME_KEY = 'truemask.lastGame';

const saveSession = (s: Session | null) =>
  (s ? AsyncStorage.setItem(SESSION_KEY, JSON.stringify(s)) : AsyncStorage.removeItem(SESSION_KEY)).catch(() => {});
const saveLastGame = (t: Ticket | null) =>
  (t ? AsyncStorage.setItem(LAST_GAME_KEY, JSON.stringify(t)) : AsyncStorage.removeItem(LAST_GAME_KEY)).catch(() => {});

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
  /** 마지막으로 끝난 게임의 내 결과 (24시간 동안). 없으면 null */
  past: PastGame | null;
  /** 지난 게임 결과 화면을 띄웠는지 (홈·대기실에서, 또는 최종 결과에서 방을 나간 뒤) */
  pastOpen: boolean;
  openPast: () => void;
  closePast: () => void;
  /** 1회권 구매 → 나만 이번 판 전부 보기 */
  buyOneGame: () => Promise<boolean>;
  /** 평생권 구매 (홈·결과 화면) → 방에 있으면 바로 나에게 적용 */
  buyLifetime: () => Promise<boolean>;
  /** 구매 복원 → 평생권이 있으면 true */
  restoreLifetime: () => Promise<boolean>;
  /** 보상형 광고를 끝까지 본 뒤, 질문 하나를 나만 보기 (마지막으로 끝난 게임) */
  peek: (idx: number, adToken: string) => Promise<boolean>;
  start: () => void;
  vote: (yes: boolean) => Promise<boolean>;
  forceReveal: () => void;
  next: () => void;
  restart: () => void;
}

/** 끝난 게임의 내 자리. secret 은 그 방에서 쓰던 토큰과 같다 */
interface Ticket {
  ticketId: string;
  secret: string;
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
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [lifetime, setLifetime] = useState(false);
  const [lifetimeOn, setLifetimeOnState] = useState(true);
  /** 서버에 알릴 값: 가졌고 + 켜 두었을 때만 true */
  const lifetimeRef = useRef(false);
  const ownedRef = useRef(false);
  const onRef = useRef(true);
  const [past, setPast] = useState<PastGame | null>(null);
  const [pastOpen, setPastOpen] = useState(false);
  const ticketRef = useRef<Ticket | null>(null);

  useEffect(() => {
    void Promise.all([purchases.hasLifetime(), purchases.isLifetimeOn()]).then(([owned, on]) => {
      ownedRef.current = owned;
      onRef.current = on;
      lifetimeRef.current = owned && on;
      setLifetime(owned);
      setLifetimeOnState(on);
      if (owned && on) void claimLifetime();
      if (owned) void syncTicketLifetime();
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

  /** 지난 게임 결과 호출. 결과로 새 상태를 받아 반영한다 */
  const ticketAct = async (fn: string, extra: Record<string, unknown> = {}, opts: { silent?: boolean } = {}) => {
    const t = ticketRef.current;
    if (!t) return false;
    const r = await rpc<PastGame | null>(fn, { p_ticket: t.ticketId, p_secret: t.secret, ...extra }, opts);
    if (!r.ok || ticketRef.current !== t) return false;
    if (!r.data) {
      // 24시간이 지나 지워졌다
      ticketRef.current = null;
      void saveLastGame(null);
      setPast(null);
      setPastOpen(false);
      return false;
    }
    setPast(r.data);
    // 방 안의 최종 결과 화면도 같은 결과를 보여주므로 맞춰 둔다
    if (stateRef.current?.myTicket === t.ticketId) void sync();
    return true;
  };

  /** GOLD MASK 상태(가졌고 켜 둠)를 지난 게임 자리에도 맞춘다 */
  const syncTicketLifetime = async () => {
    const t = ticketRef.current;
    if (!t || !ownedRef.current) return;
    const want = lifetimeRef.current;
    const r = await rpc<PastGame | null>('tm_ticket_state', { p_ticket: t.ticketId, p_secret: t.secret }, { silent: true });
    if (!r.ok || !r.data || ticketRef.current !== t) return;
    setPast(r.data);
    if (r.data.mode === 'mixed' && (r.data.myPass === 'lifetime') !== want) {
      await ticketAct('tm_ticket_lifetime', { p_receipt: want ? purchases.LIFETIME_RECEIPT : null }, { silent: true });
    }
  };

  const rememberTicket = (t: Ticket) => {
    if (ticketRef.current?.ticketId === t.ticketId) return;
    ticketRef.current = t;
    void saveLastGame(t);
    void ticketAct('tm_ticket_state', {}, { silent: true }).then((ok) => {
      if (ok) void syncTicketLifetime();
    });
  };

  // 앱을 켤 때: 마지막으로 끝난 게임이 있으면 결과를 받아 둔다 (24시간 지나면 지워짐)
  useEffect(() => {
    AsyncStorage.getItem(LAST_GAME_KEY)
      .then((raw) => {
        if (raw && !ticketRef.current) rememberTicket(JSON.parse(raw));
      })
      .catch(() => {});
  }, []);

  // 게임이 끝나면 내 자리를 기억해 둔다 (방을 나가도, "한 판 더"를 눌러도 홈에서 다시 볼 수 있게)
  const myTicket = state?.phase === 'finished' ? state.myTicket : null;
  useEffect(() => {
    const s = sessionRef.current;
    if (myTicket && s) rememberTicket({ ticketId: myTicket, secret: s.secret });
  }, [myTicket]);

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
      // 최종 결과에서 나가면 홈 대신 내 결과 화면을 그대로 보여준다 (혼자 결제하거나 광고를 볼 수 있게)
      const t = ticketRef.current;
      if (stateRef.current?.phase === 'finished' && t && stateRef.current.myTicket === t.ticketId) setPastOpen(true);
      resetToHome();
      if (a) void rpc('tm_leave', a, { silent: true });
    },
    updateSettings: (p) =>
      void act('tm_update_settings', { p_mode: p.mode ?? null, p_question_count: p.questionCount ?? null }),
    lifetime,
    past,
    pastOpen,
    openPast: () => past && setPastOpen(true),
    closePast: () => setPastOpen(false),
    buyOneGame: async () => {
      // 결제창을 띄우기 직전에 최신 상태를 확인: 이미 열려 있거나 막혔으면 결제하지 않는다
      const t = ticketRef.current;
      if (!t) return false;
      const r = await rpc<PastGame | null>('tm_ticket_state', { p_ticket: t.ticketId, p_secret: t.secret }, { silent: true });
      if (!r.ok || r.data?.purchase !== 'open') return false;
      const receipt = await purchases.buyOneGame();
      return receipt ? ticketAct('tm_ticket_unlock', { p_receipt: receipt }) : false;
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
      void syncTicketLifetime();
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
      void syncTicketLifetime();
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
        void syncTicketLifetime();
      }
      return v;
    },
    peek: (idx, adToken) => ticketAct('tm_ticket_peek', { p_idx: idx, p_ad: adToken }),
    start: () => void act('tm_start'),
    vote: (yes) => act('tm_vote', { p_yes: yes }),
    forceReveal: () => void act('tm_force_reveal'),
    next: () => void act('tm_next'),
    restart: () => void act('tm_restart'),
  };
}
