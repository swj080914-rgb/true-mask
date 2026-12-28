import type { QuestionResult, RoomState } from './protocol';
import { IS_PREVIEW_WEB } from './purchases';

/**
 * 테스트용 "직전 게임" 샘플.
 * 개발 중(로컬·Expo Go)이거나 Vercel 미리보기 주소에서, 실제로 끝까지 한 게임이 없을 때만 홈에 나온다.
 * 정식 앱·정식 웹 주소에서는 절대 나오지 않는다. 결제·광고·열기는 서버 없이 이 폰 안에서만 흉내 낸다.
 */
export const DEMO_LAST_AVAILABLE = __DEV__ || IS_PREVIEW_WEB;
export const DEMO_ROOM_ID = 'demo-last-game';

type Truth = { question: string; yes: number; genders: 'both' | 'one' | null; hidden?: boolean; masked?: boolean };

// 6명 혼성 게임 한 판. genders 는 "예"에 남녀가 섞였는지 (null 이면 열어 볼 게 없음: 전부 예 / 전부 아니오)
const TRUTH: Truth[] = [
  { question: '나는 이 방에 좋아하는 사람이 있다.', yes: 4, genders: 'both' },
  { question: '나는 이 방에 있는 사람 중에 이상형이 있다.', yes: 2, genders: 'one' },
  { question: '나는 전 애인에게 미련이 남아 있다.', yes: 3, genders: 'both' },
  { question: '이 방에 있는 사람과 사귀게 된다면, 꽤 잘 맞을 것 같은 사람이 있다.', yes: 1, genders: 'one', hidden: true },
  { question: '나는 첫눈에 반한 적이 있다.', yes: 6, genders: null },
  { question: '나는 오늘 게임하면서 거짓말한 적이 있다.', yes: 1, genders: null, masked: true },
];
const TOTAL = 6;

/** opened: 광고로 연 질문 번호 (한 판에 1개만), pass: 1회권을 샀거나 GOLD MASK가 켜져 있으면 전부 열림 */
export function demoLastGame(opened: ReadonlySet<number>, pass: RoomState['myPass'], finishedAt: string): RoomState {
  const all = pass !== null;
  const history: QuestionResult[] = TRUTH.map((t, i) => {
    const r: QuestionResult = { question: t.question, yes: t.yes, total: TOTAL };
    if (t.masked) r.masked = true;
    if (t.hidden) r.genderHidden = true;
    else if (t.genders && (all || opened.has(i))) r.yesGenders = t.genders;
    else if (t.genders) r.canPeek = true;
    return r;
  });
  return {
    roomId: DEMO_ROOM_ID,
    version: 1,
    code: 'DEMO',
    mode: 'mixed',
    questionCount: TRUTH.length,
    myPass: pass,
    purchase: all || history.every((h) => !h.canPeek) ? 'none' : 'open',
    adUsed: opened.size > 0,
    phase: 'finished',
    players: [],
    questionIndex: TRUTH.length - 1,
    currentQuestion: null,
    votedCount: TOTAL,
    voterCount: TOTAL,
    lastResult: null,
    history,
    finishedAt,
  };
}
