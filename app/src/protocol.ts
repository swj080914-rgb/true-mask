// Supabase 함수(supabase/migrations/0001_true_mask.sql)가 돌려주는 데이터 모양.
// SQL 의 truemask.state() 를 고치면 이 파일도 같이 맞춰 주세요.

export type Gender = 'M' | 'F';
export type Mode = 'mixed' | 'male' | 'female';
export type Phase = 'lobby' | 'voting' | 'reveal' | 'finished';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 12;
export const MIN_QUESTIONS = 5;
export const MAX_QUESTIONS = 8;

export interface PublicPlayer {
  id: string;
  nickname: string;
  isHost: boolean;
  connected: boolean;
  hasVoted: boolean; // 투표했는지 여부만 공개 (무엇에 투표했는지는 공개 안 함)
}

/** 한 질문의 공개 결과. 누가 Yes를 눌렀는지는 절대 담기지 않는다. 남녀 인원 숫자도 오지 않는다. */
export interface QuestionResult {
  question: string;
  yes: number;
  total: number;
  /** "예"를 누른 사람 중 남녀가 모두 있는지. 내가 연 질문(1회권 · GOLD MASK · 광고)에서만 온다. */
  yesGenders?: 'both' | 'one';
  /** 익명 보호 때문에 남녀 섞임을 숨긴 질문 (한 성별 투표자가 1명뿐이었을 때) */
  genderHidden?: boolean;
  /** 내가 광고나 1회권으로 열어볼 수 있는 질문 */
  canPeek?: boolean;
  /** 숫자를 숨기는 질문 (마지막 고정 질문). 이때 yes 는 "예"가 있었으면 1, 없었으면 0 */
  masked?: boolean;
}

export interface RoomState {
  roomId: string;
  /** 상태가 바뀔 때마다 1씩 오른다. 늦게 도착한 옛 상태를 버리는 데 사용 */
  version: number;
  code: string;
  mode: Mode;
  questionCount: number;
  /** 최종 결과의 내 자리 번호 (finished 일 때만). 방을 나가도 이 번호로 결과를 다시 보고 결제할 수 있다 */
  myTicket?: string | null;
  /** 내가 이번 판 전부 볼 수 있는지 (나에게만 오는 값. 다른 사람이 샀는지는 알 수 없다) */
  myPass: 'lifetime' | 'oneGame' | null;
  /** 내 결제 칸: none 안 보임 / open 살 수 있음 / blocked 방에 한 성별이 1명뿐이라 막힘 */
  purchase: 'none' | 'open' | 'blocked';
  phase: Phase;
  players: PublicPlayer[];
  questionIndex: number; // 0부터
  currentQuestion: string | null;
  votedCount: number;
  voterCount: number;
  lastResult: QuestionResult | null;
  history: QuestionResult[];
}

/**
 * 끝난 게임 하나의 내 결과 (방을 나가거나 "한 판 더"를 눌러도 24시간 동안 남는다).
 * 결제 관련 값은 모두 나에게만 오는 값이다.
 */
export interface PastGame {
  ticketId: string;
  mode: Mode;
  finishedAt: string;
  myPass: 'lifetime' | 'oneGame' | null;
  purchase: 'none' | 'open' | 'blocked';
  history: QuestionResult[];
}
