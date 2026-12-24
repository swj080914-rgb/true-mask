/**
 * "예"에 남녀가 둘 다 있는지 보기 · 1회권 · 평생권 · 광고 관련 문구를 전부 여기 모아 뒀어요.
 * 따옴표 안의 글자만 바꾸면 앱에 그대로 반영돼요.
 * (가격은 아래 PRICE 두 줄만 바꾸면 되고, 실제 스토어 가격도 같이 맞춰 주세요)
 */

import { MAX_PLAYERS, MIN_PLAYERS } from './protocol';

export const PRICE = {
  oneGame: '₩1,500',
  lifetime: '₩4,900',
};

/** 개인정보처리방침 페이지 (app/public/privacy.html). 스토어에도 이 주소를 적는다 */
export const PRIVACY_URL = 'https://true-mask-app.vercel.app/privacy';

export const COPY = {
  // ── 홈 맨 아래 ──
  ageNote: '만 14세 이상 이용',
  privacy: '개인정보처리방침',

  // ── 마지막 질문 ("오늘 게임하면서 거짓말한 적이 있다"): 숫자 대신 이 문구가 나와요 ──
  maskedDrumSub: '거짓말한 사람이 있을까?', // 큰 "두구두구…" 아래 작은 한 줄
  // 앞에 그림이 붙어요: "누군가는" 엔 두리번거리는 눈, "모두 솔직" 엔 웃는 가면. \n 은 줄바꿈
  maskedYes: '이 중 누군가는…\n거짓말을 했습니다',
  maskedNo: '오늘 모두\n솔직했습니다',

  // ── 최종 결과의 질문마다: 남녀 섞임 (게임 중에는 안 나와요) ─────
  locked: '“예”에 남녀 둘 다 있을까?',
  lockedTap: '눌러서 나만 보기',
  both: '“예”에 남녀 둘 다 있어요',
  one: '“예”는 한쪽 성별뿐이에요',
  hidden: '익명성을 위해 이 질문은 볼 수 없어요',
  blocked: '남자나 여자가 한 명뿐이라 이번 판은 못 열어요',
  blockedOwner: '남자나 여자가 1명뿐인 방이라\n이번 판은 GOLD MASK가 작동하지 않아요',

  // ── 최종 결과 화면 ────────────────────────────────────────────
  finishedGuide: '궁금한 질문을 눌러보세요 · 나만 볼 수 있어요',
  finishedAllButton: `이번 판 전부 보기 · ${PRICE.oneGame}`, // 앞에 흰 가면 그림이 붙어요

  // ── 질문을 눌렀을 때 아래에서 올라오는 선택창 ─────────────────
  sheetTitle: '“예”에 남녀 둘 다 있을까?',
  sheetAd: '광고 보고 이 질문만 보기', // 앞에 AD TV 그림이 붙어요 (assets/ad-tv.png)
  sheetAdNote: '광고로는 한 판에 1개만 열 수 있어요', // 광고 버튼 아래 작은 안내
  sheetAdUsed: '광고는 이번 판에 이미 썼어요.\n나머지 질문은 1회권이나 GOLD MASK로 볼 수 있어요.', // 광고를 쓴 뒤 선택창 맨 위
  sheetOneGame: `이번 판 전부 보기 · ${PRICE.oneGame}`,
  sheetLifetime: `GOLD MASK · ${PRICE.lifetime}`, // 앞에 금색 GOLD MASK 그림이 붙어요
  sheetFooter: '나만 볼 수 있어요. 내가 열었는지는 아무도 몰라요.',
  sheetAppOnly: '결제는 트루 마스크 앱에서 할 수 있어요.',
  sheetClose: '닫기',

  // 방 나가기를 누르면 한 번 더 묻는 창
  leave: '방 나가기',
  leaveTitle: '방에서 나갈까요?',
  leaveLobby: '다시 들어오려면 방 코드가 필요해요.',
  leaveFinished: '결과는 홈에서 7일 동안 다시 볼 수 있어요.',
  leaveYes: '나가기',
  leaveNo: '계속 있기',

  // ── 결제 확인 화면 (지금은 테스트 결제. 실제로는 앱스토어/플레이스토어 결제창이 떠요) ──
  payTag: '테스트 결제',
  payOneGameName: '이번 판 전부 보기',
  payOneGameDesc: '이번 판 모든 질문의 “예”에 남녀가 둘 다 있는지 나만 볼 수 있어요.',
  payLifetimeName: 'GOLD MASK',
  payLifetimeDesc: '앞으로 모든 혼성 게임에서 최종 결과를\n나만 전부 볼 수 있어요. 광고도 사라져요.',
  payRestore: '구매 복원', // GOLD MASK에만 나와요
  payRestoreNone: '복원할 구매가 없어요.',
  // 결제 전 주의 문구. GOLD MASK 결제창에는 secretBody 한 줄만 나와요.
  secretTitle: '결과는 나만 알고 있기',
  secretBody: '본 결과는 아무에게도 말하지 말아 주세요.',
  // 되는 방(O) / 안 되는 방(X) 두 줄: 게임 설명의 주의사항과 GOLD MASK 결제창에 같이 나와요
  ruleOk: '남녀 각각 2명 이상',
  ruleNo: '남자나 여자가 1명뿐',
  // GOLD MASK 결제창에서 위 두 줄 아래에 붙는 말
  lonelyOk: '작동해요',
  lonelyNo: '작동 안 해요',
  // 게임 중 알림 (화면 위에 5초 동안)
  noticeNowHost: '방장이 자리를 비워서\n이제 내가 방장이에요', // 위에 왕관 그림이 붙어요
  noticeBackToLobby: '인원이 3명보다 적어져서\n대기실로 돌아왔어요',
  payConfirm: '결제하기',
  payCancel: '취소',

  // ── 광고 화면 (지금은 테스트용 가짜 광고) ─────────────────────
  adTag: '광고',
  adTitle: '여기에 광고가 나와요',
  adDone: '다 봤어요!',
  adReward: '이 질문 열기',
  adClose: '닫기',

  // ── 배너 광고 (지금은 테스트용 가짜 배너) ─────────────────────
  bannerMock: '배너 광고 자리',

  // ── 내가 열어 둔 상태 표시 (나에게만 보임) ────────────────────
  myLifetime: 'GOLD MASK 사용 중',
  myLifetimeOff: 'GOLD MASK 꺼짐',
  // GOLD MASK 아래 작은 안내 (가진 사람에게만)
  tapToTurnOff: '눌러서 끄기',
  tapToTurnOn: '눌러서 켜기',
  // 켜고 끌 때 뜨는 확인창
  confirmOffTitle: 'GOLD MASK를 끌까요?',
  confirmOffBody: '언제든 다시 켤 수 있어요.',
  confirmOffYes: '끄기',
  confirmOnTitle: 'GOLD MASK를 켤까요?',
  confirmOnBody: '켜면 혼성 게임 최종 결과에서 “예”에\n남녀가 둘 다 있는지 나만 볼 수 있어요.',
  confirmOnYes: '켜기',
  confirmCancel: '취소',

  // ── 처음 켰을 때 나오는 게임 설명 (4장). \n 은 줄바꿈 ─────────────
  // hi: 제목에서 금색으로 강조할 부분, note: 맨 아래 작은 금색 한 줄, warn: 맨 아래 주의 상자 (warnHi 부분은 금색으로 크게)
  // caution: true 면 "주의사항 보기" 버튼이 나오고, 주의사항 창을 봐야 다음 장으로 넘어가요 (글자는 아래 caution…)
  guide: [
    { title: '누가 눌렀는지\n아무도 몰라요', hi: '아무도 몰라요', body: `친구 ${MIN_PLAYERS}~${MAX_PLAYERS}명이 한 방에 모여\n질문마다 몰래 “예” 또는 “아니오”를 눌러요.\n내 이름은 어디에도 붙지 않아요.` },
    { title: '“예”의 인원수만\n공개돼요', hi: '인원수', body: '결과엔 몇 명이 “예”라고 했는지만 나와요.\n누가 눌렀는지는 끝까지 비밀이에요.' },
    { title: '“예”에 남녀가\n둘 다 있을까?', hi: '남녀', body: '게임이 끝나면 나만 몰래 볼 수 있어요.', caution: true },
    {
      title: '방금 한 게임,\n다시 볼 수 있어요',
      hi: '다시 볼 수',
      body: '홈 오른쪽 위 ‘직전 게임’ 탭을 누르거나\n왼쪽으로 살짝 밀면 결과가 나와요.\n게임이 끝난 뒤 7일 동안 볼 수 있어요.',
      warn: '바로 직전 게임만 확인할 수 있어요',
      warnHi: '직전 게임',
    },
  ] as { title: string; hi: string; body: string; note?: string; warn?: string; warnHi?: string; caution?: boolean }[],
  // 3장의 주의사항 버튼과 아래에서 올라오는 창
  cautionOpen: '주의사항 보기',
  cautionFirst: '주의사항을 먼저 봐 주세요', // "다음" 자리. 누르면 위 버튼이 흔들려요
  cautionTag: '주의사항',
  cautionTitle: '남자도 여자도\n두 명 이상이어야 해요',
  cautionHi: '두 명 이상',
  cautionOk: '결과를 볼 수 있어요',
  cautionNo: '결과를 볼 수 없어요',
  cautionWhy: '그 한 명이 뭐라고 답했는지\n들킬 수 있거든요.',
  cautionDone: '확인했어요', // 누르면 바로 다음 장으로
  guideDrum: '두구두구…',
  guideAd: '광고 보기',
  guideNext: '다음',
  guideStart: '시작하기',
  guideReopen: '게임 방법',

  // ── 직전 게임 결과 (방을 나간 뒤 홈에서 다시 보기, 7일 보관) ──
  lastGameButton: '직전 게임 결과 보기',
  lastGameTab: '직전 게임', // 홈 오른쪽 위 손잡이 탭
  lastGameTabHint: '밀어서 보기',
  lastGameTitle: '직전 게임 결과',
  lastGameKeep: '방을 나가도 홈에서 7일 동안 다시 볼 수 있어요.',
  lastGameClose: '홈으로',
  lastGameDemo: '🧪 테스트용 샘플 (개발·미리보기에서만 보여요)',

  // ── 홈 화면: 평생권 (이름: GOLD MASK) ──────────────────────────
  // 누르면 최종 결과와 똑같은 결제 확인 화면이 떠요 (글자는 위 "결제 확인 화면"). 웹에서는 결제 대신 이 한 줄이 나와요
  homeAppOnly: 'GOLD MASK는 트루 마스크 앱에서 받을 수 있어요.',
};
