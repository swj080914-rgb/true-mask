// Supabase 함수(supabase/migrations/0001_true_mask.sql)가 돌려주는 데이터 모양.
// SQL 의 truemask.state() 를 고치면 이 파일도 같이 맞춰 주세요.

export type Gender = 'M' | 'F';
export type Mode = 'mixed' | 'male' | 'female';
export type Phase = 'lobby' | 'voting' | 'reveal' | 'finished';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 12;
export const MIN_QUESTIONS = 7;
export const MAX_QUESTIONS = 10;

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
  /** 내가 이번 판 전부 볼 수 있는지 (나에게만 오는 값. 다른 사람이 샀는지는 알 수 없다) */
  myPass: 'lifetime' | 'oneGame' | null;
  /** 내 결제 칸: none 안 보임 / open 살 수 있음 / blocked 방에 한 성별이 1명뿐이라 막힘 */
  purchase: 'none' | 'open' | 'blocked';
  /** 이번 판에 광고로 이미 질문을 열었는지 (광고는 한 사람당 한 판에 1개만. 나에게만 오는 값) */
  adUsed?: boolean;
  phase: Phase;
  players: PublicPlayer[];
  questionIndex: number; // 0부터
  currentQuestion: string | null;
  votedCount: number;
  voterCount: number;
  lastResult: QuestionResult | null;
  history: QuestionResult[];
  /** 직전 게임 보관본에만: 게임이 끝난 시각 */
  finishedAt?: string;
}
