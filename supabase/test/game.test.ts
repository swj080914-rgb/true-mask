// 로컬 Postgres 에 마이그레이션을 적용한 뒤, 앱과 똑같이 anon 역할로 RPC 를 호출해 검증한다.
// 실행: DATABASE_URL=postgres://postgres@localhost:54329/postgres npm test
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 });

/** 앱이 하는 것과 같이 anon 권한으로 함수 호출 */
async function rpc<T = any>(fn: string, args: Record<string, unknown>, ip?: string): Promise<T> {
  const c = await db.connect();
  try {
    await c.query('begin; set local role anon');
    // Supabase API 가 넘겨주는 요청 헤더 흉내 (IP 별 요청 제한 테스트용)
    if (ip) await c.query(`select set_config('request.headers', $1, true)`, [JSON.stringify({ 'x-forwarded-for': `${ip}, 10.0.0.1` })]);
    const keys = Object.keys(args);
    const sql = `select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`;
    const { rows } = await c.query(sql, Object.values(args));
    await c.query('commit');
    return rows[0].r;
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}

/** anon 권한으로 아무 SQL 실행 (권한 테스트용) */
async function asAnon(sql: string) {
  const c = await db.connect();
  try {
    await c.query('begin; set local role anon');
    return await c.query(sql);
  } finally {
    await c.query('rollback');
    c.release();
  }
}

type P = { id: string; secret: string; name: string };
const auth = (p: P) => ({ p_player: p.id, p_secret: p.secret });
const receipt = () => `mock-receipt:${crypto.randomUUID()}`;

async function room(genders: ('M' | 'F')[], mode = 'mixed', count = 5) {
  const created = await rpc('tm_create_room', {
    p_nickname: 'p0', p_gender: genders[0], p_mode: mode, p_question_count: count,
  });
  // 앱에서는 7개부터 고를 수 있지만, 테스트는 짧게 하려고 5개짜리 방을 쓴다
  if (count < 7) await db.query('update truemask.rooms set question_count = $1 where id = $2', [count, created.state.roomId]);
  const players: P[] = [{ id: created.playerId, secret: created.secret, name: 'p0' }];
  for (let i = 1; i < genders.length; i++) {
    const j = await rpc('tm_join_room', { p_code: created.state.code, p_nickname: `p${i}`, p_gender: genders[i] });
    players.push({ id: j.playerId, secret: j.secret, name: `p${i}` });
  }
  return { code: created.state.code as string, roomId: created.state.roomId as string, players };
}

const voteAll = async (ps: P[], yes: boolean[]) => {
  let s: any;
  for (let i = 0; i < ps.length; i++) s = await rpc('tm_vote', { ...auth(ps[i]), p_yes: yes[i] });
  return s;
};

// 실제 질문은 지금 혼성뿐이라, 남자끼리 · 여자끼리 방 테스트용 질문을 잠깐 넣었다가 지운다
const FIXTURE = '[테스트] ';
beforeAll(async () => {
  await db.query(
    `insert into truemask.questions (mode, body)
     select m, $1 || m || ' 질문 ' || i from unnest(array['male','female']) m, generate_series(1, 8) i
     on conflict do nothing`,
    [FIXTURE],
  );
});
afterAll(async () => {
  await db.query(`delete from truemask.questions where body like $1`, [FIXTURE + '%']);
  await db.end();
});

describe('권한 (익명성의 핵심)', () => {
  it('앱(anon)은 투표·참가자·방 테이블을 직접 읽을 수 없다', async () => {
    for (const t of ['votes', 'players', 'rooms', 'results', 'questions', 'premium_receipts',
      'archives', 'archive_results', 'archive_seats', 'archive_peeks']) {
      await expect(asAnon(`select * from truemask.${t}`)).rejects.toThrow(/permission denied/);
    }
  });

  it('내부 함수는 앱에서 호출할 수 없다', async () => {
    await expect(asAnon(`select truemask.state(gen_random_uuid())`)).rejects.toThrow(/permission denied/);
  });

  it('신호 테이블은 읽을 수 있지만 쓸 수는 없다', async () => {
    await expect(asAnon('select * from public.tm_room_signals')).resolves.toBeTruthy();
    await expect(asAnon(`update public.tm_room_signals set version = 0`)).rejects.toThrow(/permission denied/);
  });

  it('비밀 토큰이 틀리면 남의 자리로 투표할 수 없다', async () => {
    const { players } = await room(['M', 'F', 'M']);
    await rpc('tm_start', auth(players[0]));
    await expect(
      rpc('tm_vote', { p_player: players[1].id, p_secret: players[0].secret, p_yes: true }),
    ).rejects.toThrow(/나가졌/);
  });
});

describe('게임 진행', () => {
  it('방 코드는 5자리, 소문자로도 입장된다', async () => {
    const { code } = await room(['M']);
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
    const j = await rpc('tm_join_room', { p_code: code.toLowerCase(), p_nickname: 'x', p_gender: 'F' });
    expect(j.state.players).toHaveLength(2);
  });

  it('없는 코드, 중복 닉네임은 입장 실패', async () => {
    const { code } = await room(['M']);
    expect((await rpc('tm_join_room', { p_code: 'ZZZZZ', p_nickname: 'a', p_gender: 'M' })).error).toMatch(/존재하지 않아요/);
    await expect(rpc('tm_join_room', { p_code: code, p_nickname: 'p0', p_gender: 'M' })).rejects.toThrow(/닉네임/);
  });

  it('3명 미만이면 시작 불가, 방장만 시작 가능', async () => {
    const a = await room(['M', 'F']);
    await expect(rpc('tm_start', auth(a.players[0]))).rejects.toThrow(/최소 3명/);
    const b = await room(['M', 'F', 'M']);
    await expect(rpc('tm_start', auth(b.players[1]))).rejects.toThrow(/방장/);
  });

  it('모두 투표하면 Yes 수만 공개되고 개별 투표는 DB에서도 사라진다', async () => {
    const { players, roomId } = await room(['M', 'F', 'M', 'F']);
    const started = await rpc('tm_start', auth(players[0]));
    expect(started.phase).toBe('voting');
    expect(started.currentQuestion).toBeTruthy();
    expect(started.voterCount).toBe(4);

    const mid = await voteAll(players.slice(0, 3), [true, false, true]);
    expect(mid.phase).toBe('voting');
    expect(mid.votedCount).toBe(3);
    const s = await rpc('tm_vote', { ...auth(players[3]), p_yes: false });
    expect(s.phase).toBe('reveal');
    expect(s.lastResult).toEqual({ question: s.currentQuestion, yes: 2, total: 4 });

    const json = JSON.stringify(s);
    expect(json).not.toMatch(/gender"|yesGenders|secret|"yes":true|"yes":false/);
    const { rows } = await db.query('select count(*)::int n from truemask.votes where room_id = $1', [roomId]);
    expect(rows[0].n).toBe(0);
  });

  it('두 번 투표할 수 없다', async () => {
    const { players } = await room(['M', 'F', 'M']);
    await rpc('tm_start', auth(players[0]));
    await rpc('tm_vote', { ...auth(players[0]), p_yes: true });
    await expect(rpc('tm_vote', { ...auth(players[0]), p_yes: false })).rejects.toThrow(/이미/);
  });

  /** 5문제를 끝까지 진행. yes[i] 는 i번째 사람의 답 */
  const playToEnd = async (ps: P[], yes: boolean[]) => {
    let s: any;
    for (let q = 0; q < 5; q++) {
      s = await voteAll(ps, yes);
      s = await rpc('tm_next', auth(ps[0]));
    }
    return s;
  };

  // 3남 3녀 방. 아래 답들은 "예"가 2명이라 방 구성만으로는 답이 뻔하지 않다 (사서 볼 만한 질문)
  const SIX: ('M' | 'F')[] = ['M', 'F', 'M', 'F', 'M', 'F'];
  const BOTH = [true, true, false, false, false, false]; // 남1 여1 → both
  const ONE = [true, false, true, false, false, false]; // 남2 → one
  const ad = () => `mock-ad:${crypto.randomUUID()}`;
  /** 마지막 고정 질문은 숫자도 남녀 섞임도 숨기므로, 결제 테스트는 나머지 질문만 본다 */
  const qs = (st: any) => st.history.filter((h: any) => !h.masked);

  /** 질문마다 answers[q] 로 투표하고 끝까지 진행 */
  const playAll = async (ps: P[], answers: boolean[][]) => {
    let s: any;
    for (const a of answers) {
      await voteAll(ps, a);
      s = await rpc('tm_next', auth(ps[0]));
    }
    return s;
  };

  it('게임 중에는 결제 칸도, 남녀 섞임도 없다 (GOLD MASK·1회권 포함). 최종 결과에서만 열린다', async () => {
    const { players } = await room(SIX);
    await rpc('tm_claim_lifetime', { ...auth(players[1]), p_receipt: 'mock-lifetime' });
    let s = await rpc('tm_start', auth(players[0]));
    expect(s.purchase).toBe('none');
    s = await voteAll(players, BOTH);
    expect(s.phase).toBe('reveal');
    expect(s.purchase).toBe('none');
    expect(s.lastResult).toEqual({ question: s.currentQuestion, yes: 2, total: 6 });
    s = await rpc('tm_sync', auth(players[1])); // GOLD MASK 가진 사람도 게임 중엔 안 보인다
    expect(s.myPass).toBeNull();
    expect(s.lastResult.yesGenders).toBeUndefined();
    await expect(rpc('tm_unlock_premium', { ...auth(players[2]), p_receipt: receipt() })).rejects.toThrow(/최종 결과/);
    await expect(rpc('tm_peek', { ...auth(players[2]), p_idx: 0, p_ad: ad() })).rejects.toThrow(/최종 결과/);
    await rpc('tm_next', auth(players[0]));
    s = await playAll(players, [ONE, ONE, ONE, ONE]);
    expect(s.phase).toBe('finished');
    expect(s.purchase).toBe('open');
    expect(qs(s).every((h: any) => h.canPeek && !h.yesGenders)).toBe(true);
    // 남녀 인원 숫자는 어떤 경우에도 보내지 않는다
    expect(JSON.stringify(s)).not.toMatch(/genderBreakdown|"M"|"F"/);
  });

  it('1회권: 최종 결과에서 산 사람 본인에게만 모든 질문이 보인다', async () => {
    const { players } = await room(SIX);
    await rpc('tm_start', auth(players[0]));
    await playAll(players, [BOTH, ONE, ONE, ONE, BOTH]);
    const before = await rpc('tm_sync', auth(players[0]));
    await expect(rpc('tm_unlock_premium', { ...auth(players[3]), p_receipt: 'fake' })).rejects.toThrow(/결제/);
    const s = await rpc('tm_unlock_premium', { ...auth(players[3]), p_receipt: receipt() }); // 방장 아니어도 됨
    expect(s.myPass).toBe('oneGame');
    expect(s.purchase).toBe('none');
    expect(qs(s).map((h: any) => h.yesGenders)).toEqual(['both', 'one', 'one', 'one']);
    // 다른 사람 화면은 그대로이고, 방 신호도 오르지 않는다 (누가 샀는지 티 나지 않게)
    const other = await rpc('tm_sync', auth(players[0]));
    expect(other.version).toBe(before.version);
    expect(other.myPass).toBeNull();
    expect(other.purchase).toBe('open');
    expect(qs(other).every((h: any) => h.canPeek && !h.yesGenders)).toBe(true);
    expect(JSON.stringify(other)).not.toMatch(/oneGame/);
  });

  it('이미 산 사람은 또 살 수 없고, 같은 영수증은 다시 쓸 수 없다', async () => {
    const { players } = await room(SIX);
    await rpc('tm_start', auth(players[0]));
    await playAll(players, [BOTH, BOTH, BOTH, BOTH, BOTH]);
    const r = receipt();
    await rpc('tm_unlock_premium', { ...auth(players[0]), p_receipt: r });
    await expect(rpc('tm_unlock_premium', { ...auth(players[0]), p_receipt: receipt() })).rejects.toThrow(/이미 이번 판/);
    await expect(rpc('tm_unlock_premium', { ...auth(players[1]), p_receipt: r })).rejects.toThrow(/이미 사용/);
    // 다른 사람은 따로 살 수 있다
    expect((await rpc('tm_unlock_premium', { ...auth(players[1]), p_receipt: receipt() })).myPass).toBe('oneGame');
  });

  it('방에 남자나 여자가 1명뿐이면 결제·광고가 막힌다', async () => {
    const { players } = await room(['M', 'M', 'M', 'F']);
    await rpc('tm_start', auth(players[0]));
    const s = await playToEnd(players, [true, true, false, true]);
    expect(s.purchase).toBe('blocked');
    expect(qs(s).some((h: any) => h.canPeek)).toBe(false);
    await expect(rpc('tm_unlock_premium', { ...auth(players[0]), p_receipt: receipt() })).rejects.toThrow(/1명뿐/);
    await expect(rpc('tm_peek', { ...auth(players[0]), p_idx: 0, p_ad: ad() })).rejects.toThrow(/1명뿐/);
  });

  it('게임이 끝난 뒤 친구들이 나가서 한 성별이 1명이 되어도 결제는 막히지 않는다', async () => {
    const { players } = await room(SIX); // 남 0,2,4 / 여 1,3,5
    await rpc('tm_start', auth(players[0]));
    await playAll(players, [BOTH, BOTH, BOTH, BOTH, BOTH]);
    await rpc('tm_leave', auth(players[3]));
    await rpc('tm_leave', auth(players[5])); // 방에 여자 1명만 남음
    const s = await rpc('tm_sync', auth(players[1]));
    expect(s.purchase).toBe('open');
    const t = await rpc('tm_unlock_premium', { ...auth(players[1]), p_receipt: receipt() });
    expect(t.myPass).toBe('oneGame');
  });

  it('한 성별이 1명뿐인 방은 GOLD MASK가 있어도 아무것도 보이지 않는다', async () => {
    const { players } = await room(['M', 'M', 'M', 'F']);
    await rpc('tm_claim_lifetime', { ...auth(players[0]), p_receipt: 'mock-lifetime' });
    await rpc('tm_start', auth(players[0]));
    const s = await playToEnd(players, [true, true, true, true]);
    expect(s.myPass).toBe('lifetime');
    expect(qs(s).every((h: any) => h.genderHidden && !h.yesGenders)).toBe(true);
    expect(s.purchase).toBe('blocked'); // 앱이 "이번 판은 GOLD MASK가 작동하지 않아요"를 띄운다
  });

  it('전부 "예"나 전부 "아니오"라 열어 볼 질문이 없으면 결제 칸을 띄우지 않는다', async () => {
    for (const ans of [true, false]) {
      const { players } = await room(SIX);
      await rpc('tm_start', auth(players[0]));
      const s = await playToEnd(players, SIX.map(() => ans));
      expect(s.purchase).toBe('none');
      expect(qs(s).some((h: any) => h.canPeek)).toBe(false);
      await expect(rpc('tm_unlock_premium', { ...auth(players[0]), p_receipt: receipt() })).rejects.toThrow();
    }
  });

  it('혼성이 아니면 결제 칸이 없고, GOLD MASK가 있어도 아무것도 안 보인다', async () => {
    const { players } = await room(['M', 'M', 'M', 'M']);
    await rpc('tm_claim_lifetime', { ...auth(players[1]), p_receipt: 'mock-lifetime' });
    await rpc('tm_start', auth(players[0]));
    await playToEnd(players, [true, true, false, false]);
    const s = await rpc('tm_sync', auth(players[1]));
    expect(s.purchase).toBe('none');
    expect(s.myPass).toBeNull();
    expect(qs(s).some((h: any) => h.yesGenders || h.genderHidden || h.canPeek)).toBe(false);
  });

  it('한 판 더는 없다', async () => {
    const { rows } = await db.query(`select 1 from pg_proc where proname = 'tm_restart'`);
    expect(rows).toHaveLength(0);
  });

  const last = (p: P, extra: Record<string, unknown> = {}) => rpc('tm_last_game', { ...auth(p), ...extra });
  const aid = (st: any) => st.roomId as string;

  it('직전 게임: 방을 나간 뒤에도 본인만 다시 보고, 광고·1회권으로 열 수 있다', async () => {
    const { players } = await room(SIX);
    expect(await last(players[1])).toBeNull(); // 아직 끝난 게임이 없다
    await rpc('tm_start', auth(players[0]));
    await playAll(players, [BOTH, ONE, BOTH, ONE, BOTH]);
    await rpc('tm_unlock_premium', { ...auth(players[0]), p_receipt: receipt() });

    // 나간 사람도 볼 수 있다. 닉네임·성별은 없다
    await rpc('tm_leave', auth(players[1]));
    let s = await last(players[1]);
    expect(s.phase).toBe('finished');
    expect(s.history).toHaveLength(5);
    expect(s.players).toEqual([]);
    expect(s.purchase).toBe('open');
    expect(s.myPass).toBeNull();
    expect(qs(s).every((h: any) => h.canPeek && !h.yesGenders)).toBe(true);
    expect(JSON.stringify(s)).not.toMatch(/"p\d"|"M"|"F"/);
    // 토큰이 틀리면 아무것도 없다
    expect(await rpc('tm_last_game', { p_player: players[1].id, p_secret: players[2].secret })).toBeNull();

    // 광고로 질문 하나
    s = await rpc('tm_last_peek', { ...auth(players[1]), p_archive: aid(s), p_idx: 1, p_ad: ad() });
    expect(s.history[1].yesGenders).toBe('one');
    expect(s.history.filter((h: any) => h.yesGenders)).toHaveLength(1);
    await expect(rpc('tm_last_peek', { ...auth(players[1]), p_archive: aid(s), p_idx: 1, p_ad: ad() })).rejects.toThrow(/이미/);

    // 집에서 1회권
    await rpc('tm_leave', auth(players[2]));
    const s2 = await rpc('tm_last_unlock', { ...auth(players[2]), p_archive: aid(s), p_receipt: receipt() });
    expect(s2.myPass).toBe('oneGame');
    expect(qs(s2).every((h: any) => h.yesGenders)).toBe(true);
    await expect(rpc('tm_last_unlock', { ...auth(players[2]), p_archive: aid(s), p_receipt: receipt() })).rejects.toThrow(/이미/);
    // 다른 사람에게는 변화 없음
    expect((await last(players[1])).myPass).toBeNull();

    // 방에서 산 1회권은 보관본에도 남는다
    expect((await last(players[0])).myPass).toBe('oneGame');
    // 아직 방에 있는 사람이 보관본에서 열면 방 화면에도 보인다
    await rpc('tm_last_peek', { ...auth(players[3]), p_archive: aid(s), p_idx: 0, p_ad: ad() });
    expect((await rpc('tm_sync', auth(players[3]))).history[0].yesGenders).toBe('both');
    // GOLD MASK를 켜 둔 사람은 전부 보인다 (가짜 값은 무시)
    expect((await last(players[4], { p_lifetime: 'mock-lifetime' })).myPass).toBe('lifetime');
    expect((await last(players[4], { p_lifetime: 'fake' })).myPass).toBeNull();
  });

  it('직전 게임도 한 성별이 1명뿐이면 막히고, 혼성이 아니면 결제 칸이 없다', async () => {
    const a = await room(['M', 'F', 'F', 'F']);
    await rpc('tm_start', auth(a.players[0]));
    await playToEnd(a.players, [true, true, true, false]);
    const s = await last(a.players[1]);
    expect(s.purchase).toBe('blocked');
    await expect(rpc('tm_last_unlock', { ...auth(a.players[1]), p_archive: aid(s), p_receipt: receipt() })).rejects.toThrow(/1명뿐/);
    expect((await last(a.players[1], { p_lifetime: 'mock-lifetime' })).myPass).toBeNull();

    const b = await room(['M', 'M', 'M']);
    await rpc('tm_start', auth(b.players[0]));
    await playToEnd(b.players, [true, false, true]);
    const t = await last(b.players[2]);
    expect(t.history).toHaveLength(5);
    expect(t.purchase).toBe('none');
  });

  it('직전 게임은 7일이 지나면 지워진다', async () => {
    const { players } = await room(['M', 'F', 'M']);
    await rpc('tm_start', auth(players[0]));
    await playToEnd(players, [true, false, true]);
    const s = await last(players[1]);
    await db.query(`update truemask.archives set finished_at = now() - interval '8 days' where id = $1`, [aid(s)]);
    await rpc('tm_create_room', { p_nickname: 'z', p_gender: 'M', p_mode: 'mixed', p_question_count: 5 });
    expect(await last(players[1])).toBeNull();
  });

  it('GOLD MASK: 가진 사람 본인에게만 최종 결과가 전부 보이고, 다른 사람은 알 수 없다', async () => {
    const { players } = await room(SIX);
    await expect(rpc('tm_claim_lifetime', { ...auth(players[3]), p_receipt: 'fake' })).rejects.toThrow(/평생권/);
    const before = await rpc('tm_sync', auth(players[0]));
    let s = await rpc('tm_claim_lifetime', { ...auth(players[3]), p_receipt: 'mock-lifetime' });
    expect(s.myPass).toBeNull(); // 대기실에선 아직
    const other = await rpc('tm_sync', auth(players[0]));
    expect(other.version).toBe(before.version);
    expect(JSON.stringify(other)).not.toMatch(/lifetime/i);
    await rpc('tm_start', auth(players[0]));
    await playAll(players, [BOTH, ONE, BOTH, ONE, BOTH]);
    s = await rpc('tm_sync', auth(players[3]));
    expect(s.myPass).toBe('lifetime');
    expect(s.purchase).toBe('none');
    expect(qs(s).map((h: any) => h.yesGenders)).toEqual(['both', 'one', 'both', 'one']);
    expect(qs(await rpc('tm_sync', auth(players[0]))).some((h: any) => h.yesGenders)).toBe(false);
  });

  it('최종 결과에서 GOLD MASK를 사면 바로 전부 보인다', async () => {
    const { players } = await room(SIX);
    await rpc('tm_start', auth(players[0]));
    await playAll(players, [BOTH, ONE, BOTH, ONE, BOTH]);
    const s = await rpc('tm_claim_lifetime', { ...auth(players[2]), p_receipt: 'mock-lifetime' });
    expect(s.myPass).toBe('lifetime');
    expect(qs(s).every((h: any) => h.yesGenders)).toBe(true);
  });

  it('광고: 최종 결과에서 누구나 광고 1편으로 질문 1개를 본인만 볼 수 있다 (한 판에 1번)', async () => {
    const { players } = await room(SIX);
    await rpc('tm_start', auth(players[0]));
    await playAll(players, [ONE, BOTH, BOTH, BOTH, BOTH]);
    const a = ad();
    await expect(rpc('tm_peek', { ...auth(players[4]), p_idx: 0, p_ad: 'fake' })).rejects.toThrow(/확인하지/);
    await expect(rpc('tm_peek', { ...auth(players[4]), p_idx: 9, p_ad: a })).rejects.toThrow(/없어요/);
    let s = await rpc('tm_peek', { ...auth(players[4]), p_idx: 0, p_ad: a }); // 방장 아니어도 됨
    expect(s.history[0].yesGenders).toBe('one');
    expect(s.history[0].canPeek).toBeUndefined();
    expect(qs(s).slice(1).every((h: any) => h.canPeek && !h.yesGenders)).toBe(true);
    expect(s.purchase).toBe('open'); // 나머지 질문은 1회권 · GOLD MASK로
    expect(s.adUsed).toBe(true);
    await expect(rpc('tm_peek', { ...auth(players[4]), p_idx: 0, p_ad: ad() })).rejects.toThrow(/이미 연/);
    await expect(rpc('tm_peek', { ...auth(players[2]), p_idx: 0, p_ad: a })).rejects.toThrow(/이미 사용한 광고/);
    expect((await rpc('tm_sync', auth(players[2]))).history[0].yesGenders).toBeUndefined();
    expect((await rpc('tm_sync', auth(players[2]))).adUsed).toBe(false); // 다른 사람은 아직 쓸 수 있다
    // 같은 판에서 두 번째 광고는 안 된다 (방에서든 직전 게임에서든)
    await expect(rpc('tm_peek', { ...auth(players[4]), p_idx: 3, p_ad: ad() })).rejects.toThrow(/한 판에 질문 1개만/);
    const arch = (await rpc('tm_last_game', auth(players[4]))).roomId;
    await expect(rpc('tm_last_peek', { ...auth(players[4]), p_archive: arch, p_idx: 3, p_ad: ad() })).rejects.toThrow(/한 판에 질문 1개만/);
    // 1회권은 광고를 쓴 뒤에도 살 수 있다
    s = await rpc('tm_unlock_premium', { ...auth(players[4]), p_receipt: receipt() });
    expect(qs(s).every((h: any) => h.yesGenders)).toBe(true);
  });

  it('방에서 광고·1회권으로 연 것은 방을 나간 뒤 직전 게임에도 그대로 남는다', async () => {
    const { players } = await room(SIX);
    await rpc('tm_start', auth(players[0]));
    await playAll(players, [ONE, BOTH, BOTH, BOTH, BOTH]);
    await rpc('tm_peek', { ...auth(players[1]), p_idx: 0, p_ad: ad() });
    await rpc('tm_unlock_premium', { ...auth(players[2]), p_receipt: receipt() });
    await rpc('tm_leave', auth(players[1]));
    await rpc('tm_leave', auth(players[2]));
    // 광고로 연 사람: 그 질문 1개만 열려 있고, 광고는 이미 쓴 상태. 나머지는 1회권으로 살 수 있다
    const a = await rpc('tm_last_game', auth(players[1]));
    expect(a.history[0].yesGenders).toBe('one');
    expect(a.history.filter((h: any) => h.yesGenders)).toHaveLength(1);
    expect(a.adUsed).toBe(true);
    expect(a.purchase).toBe('open');
    // 1회권을 산 사람: 전부 열려 있고 다시 사라고 하지 않는다
    const b = await rpc('tm_last_game', auth(players[2]));
    expect(b.myPass).toBe('oneGame');
    expect(b.purchase).toBe('none');
    expect(qs(b).every((h: any) => h.yesGenders)).toBe(true);
  });

  it('광고로 1개만 연 뒤 방을 나가 GOLD MASK를 사면 직전 게임이 전부 열린다', async () => {
    const { players } = await room(SIX);
    await rpc('tm_start', auth(players[0]));
    await playAll(players, [ONE, BOTH, BOTH, BOTH, BOTH]);
    await rpc('tm_peek', { ...auth(players[1]), p_idx: 0, p_ad: ad() });
    await rpc('tm_leave', auth(players[1]));
    const before = await rpc('tm_last_game', auth(players[1]));
    expect(before.history.filter((h: any) => h.yesGenders)).toHaveLength(1);
    const after = await rpc('tm_last_game', { ...auth(players[1]), p_lifetime: 'mock-lifetime' });
    expect(after.myPass).toBe('lifetime');
    expect(after.purchase).toBe('none');
    expect(qs(after).every((h: any) => h.yesGenders)).toBe(true);
    // 산 사람에게만 열린다
    const other = await rpc('tm_last_game', auth(players[3]));
    expect(other.history.some((h: any) => h.yesGenders)).toBe(false);
  });

  it('광고: 직전 게임에서 광고를 쓰면 방에서도 같은 판에는 더 못 쓴다', async () => {
    const { players } = await room(SIX);
    await rpc('tm_start', auth(players[0]));
    await playAll(players, [ONE, BOTH, BOTH, BOTH, BOTH]);
    const arch = (await rpc('tm_last_game', auth(players[1]))).roomId;
    const l = await rpc('tm_last_peek', { ...auth(players[1]), p_archive: arch, p_idx: 1, p_ad: ad() });
    expect(l.adUsed).toBe(true);
    await expect(rpc('tm_peek', { ...auth(players[1]), p_idx: 2, p_ad: ad() })).rejects.toThrow(/한 판에 질문 1개만/);
  });

  it('방 구성만으로 답이 뻔한 질문은 팔지 않는다 (산 사람에게는 보인다)', async () => {
    const { players } = await room(SIX);
    await rpc('tm_start', auth(players[0]));
    let s = await playAll(players, [
      [true, false, false, false, false, false], // "예" 1명 → 당연히 한쪽
      [true, true, true, true, false, false], // "예" 4명 → 한 성별(3명)보다 많으니 당연히 남녀 모두
      [false, false, false, false, false, false], // "예" 0명
      ONE,
      ONE,
    ]);
    expect(qs(s).map((h: any) => !!h.canPeek)).toEqual([false, false, false, true]);
    await expect(rpc('tm_peek', { ...auth(players[1]), p_idx: 0, p_ad: ad() })).rejects.toThrow(/열 수 없어요/);
    s = await rpc('tm_unlock_premium', { ...auth(players[1]), p_receipt: receipt() });
    expect(qs(s).map((h: any) => h.yesGenders ?? null)).toEqual(['one', 'both', null, 'one']);
  });

  it('익명 보호로 숨긴 질문은 열 수 없다 (게임 중 한 성별이 1명으로 줄었을 때)', async () => {
    const a = await room(['M', 'F', 'M', 'F', 'F']);
    await rpc('tm_start', auth(a.players[0]));
    await voteAll(a.players, [true, false, true, false, false]);
    await rpc('tm_next', auth(a.players[0]));
    await rpc('tm_leave', auth(a.players[2])); // 남자 1명만 남음 → 이후 질문은 숨기고, 결제도 막힌다
    const rest = [a.players[0], a.players[1], a.players[3], a.players[4]];
    const s = await playAll(rest, [[true, true, false, true], [true, true, false, true], [true, true, false, true], [true, true, false, true]]);
    expect(s.phase).toBe('finished');
    expect(s.purchase).toBe('blocked');
    expect(qs(s).some((h: any) => h.canPeek)).toBe(false);
    await expect(rpc('tm_peek', { ...auth(a.players[1]), p_idx: 0, p_ad: ad() })).rejects.toThrow(/1명뿐/);
  });

  it('게임 중 한 성별이 1명만 남으면 그 전 질문도 GOLD MASK에게 보이지 않는다 (방, 직전 게임 모두)', async () => {
    const { players } = await room(['M', 'M', 'M', 'F', 'F']);
    await rpc('tm_claim_lifetime', { ...auth(players[0]), p_receipt: 'mock-lifetime' });
    await rpc('tm_start', auth(players[0]));
    await voteAll(players, [true, false, false, true, false]); // 이때는 여자 2명이라 남녀 섞임이 기록된다
    await rpc('tm_next', auth(players[0]));
    await rpc('tm_leave', auth(players[4])); // 여자 1명만 남음
    const s = await playAll(players.slice(0, 4), Array(4).fill([true, false, false, true]));
    expect(s.phase).toBe('finished');
    expect(s.purchase).toBe('blocked');
    expect(s.history.some((h: any) => h.yesGenders || h.canPeek)).toBe(false);
    expect(qs(s).every((h: any) => h.genderHidden)).toBe(true);
    const last = await rpc('tm_last_game', { ...auth(players[0]), p_lifetime: 'mock-lifetime' });
    expect(last.history.some((h: any) => h.yesGenders || h.canPeek)).toBe(false);
    const { rows } = await db.query('select count(*)::int n from truemask.archive_results where archive_id = $1 and yes_genders is not null', [last.roomId]);
    expect(rows[0].n).toBe(0); // 서버에도 남지 않는다
  });

  it('질문 수만큼 진행 후 종료, 질문은 중복 없음, 모드 질문만 사용', async () => {
    const { players } = await room(['F', 'F', 'F'], 'female', 8);
    await rpc('tm_start', auth(players[0]));
    const asked = new Set<string>();
    let s: any;
    for (let i = 0; i < 8; i++) {
      s = await voteAll(players, [true, false, i % 2 === 0]);
      asked.add(s.currentQuestion);
      s = await rpc('tm_next', auth(players[0]));
    }
    expect(s.phase).toBe('finished');
    expect(s.history).toHaveLength(8);
    expect(asked.size).toBe(8);
    const { rows } = await db.query(
      `select body from truemask.questions where mode in ('female','common')`,
    );
    const allowed = new Set(rows.map((r) => r.body));
    for (const q of asked) expect(allowed.has(q)).toBe(true);

  });

  it('모드는 시작할 때 참가자 성별 구성으로 자동으로 정해진다', async () => {
    const pick = async (genders: ('M' | 'F')[], asked: string) => {
      const { players } = await room(genders, asked);
      return rpc('tm_start', auth(players[0]));
    };
    expect((await pick(['M', 'M', 'M'], 'female')).mode).toBe('male');
    expect((await pick(['F', 'F', 'F'], 'mixed')).mode).toBe('female');
    expect((await pick(['F', 'M', 'F'], 'male')).mode).toBe('mixed');

    // 남자만 있는 방에는 남자/공통 질문만 나온다
    const s = await pick(['M', 'M', 'M'], 'mixed');
    const { rows } = await db.query(`select body from truemask.questions where mode in ('male','common')`);
    expect(new Set(rows.map((r) => r.body)).has(s.currentQuestion)).toBe(true);
  });

  it('GOLD MASK는 껐다 켤 수 있다 (끄면 그 사람도 남녀 섞임을 못 본다)', async () => {
    const SIX4: ('M' | 'F')[] = ['M', 'F', 'M', 'F'];
    const { players } = await room(SIX4, 'mixed', 5);
    await rpc('tm_claim_lifetime', { ...auth(players[1]), p_receipt: 'mock-lifetime' });
    await rpc('tm_start', auth(players[0]));
    for (let i = 0; i < 5; i++) {
      await voteAll(players, [true, true, false, false]);
      await rpc('tm_next', auth(players[0]));
    }
    let s = await rpc('tm_sync', auth(players[1]));
    expect(s.myPass).toBe('lifetime');
    s = await rpc('tm_release_lifetime', auth(players[1]));
    expect(s.myPass).toBeNull();
    expect(s.history.some((h: any) => h.yesGenders)).toBe(false);
    s = await rpc('tm_claim_lifetime', { ...auth(players[1]), p_receipt: 'mock-lifetime' });
    expect(s.myPass).toBe('lifetime');
  });

  it('마지막 고정 질문은 매 판 마지막에 한 번만 나온다', async () => {
    const { rows } = await db.query(`select body from truemask.questions where is_last and enabled`);
    const last = rows[0].body;
    const { players } = await room(['M', 'F', 'F'], 'mixed', 5);
    let s = await rpc('tm_start', auth(players[0]));
    const asked: string[] = [];
    for (let i = 0; i < 5; i++) {
      s = await voteAll(players, [true, false, true]);
      asked.push(s.currentQuestion);
      s = await rpc('tm_next', auth(players[0]));
    }
    expect(s.phase).toBe('finished');
    expect(asked[4]).toBe(last);
    expect(asked.filter((q) => q === last)).toHaveLength(1);
  });

  it('꼭 나오는 질문은 혼성 게임에 매번 한 번, 랜덤 자리에 나온다', async () => {
    const { rows } = await db.query(`select body from truemask.questions where is_must and enabled and mode = 'mixed'`);
    expect(rows).toHaveLength(1);
    const must = rows[0].body;
    const picked = async (genders: ('M' | 'F')[], count: number) => {
      const { roomId, players } = await room(genders, 'mixed', count);
      await rpc('tm_start', auth(players[0]));
      const r = await db.query(`select questions from truemask.rooms where id = $1`, [roomId]);
      return r.rows[0].questions as string[];
    };
    const places = new Set<number>();
    for (let i = 0; i < 40; i++) {
      const q = await picked(['M', 'F', 'F'], 5);
      expect(q).toHaveLength(5);
      expect(new Set(q).size).toBe(5);
      expect(q.filter((x) => x === must)).toHaveLength(1);
      places.add(q.indexOf(must));
    }
    expect([...places].sort()).toEqual([0, 1, 2, 3]); // 마지막 자리는 고정 질문
    for (const g of ['M', 'F'] as const) expect(await picked([g, g, g], 8)).not.toContain(must);
  });

  it('혼성 방은 고정 질문 말고 섞인 방 질문이 7·8개 판에 2개, 9·10개 판에 3개 나온다', async () => {
    const { rows } = await db.query(`select body, mode, is_must, is_last from truemask.questions where mode in ('mixed', 'common')`);
    const info = new Map(rows.map((q) => [q.body, q]));
    const seen = new Set<string>();
    for (const [count, mixed] of [[7, 2], [8, 2], [9, 3], [10, 3]]) {
      for (let i = 0; i < 12; i++) {
        const { roomId, players } = await room(['M', 'F', 'F'], 'mixed', count);
        await rpc('tm_start', auth(players[0]));
        const r = await db.query(`select questions from truemask.rooms where id = $1`, [roomId]);
        const q: string[] = r.rows[0].questions;
        expect(new Set(q).size).toBe(count);
        const rest = q.map((b) => info.get(b)!).filter((x) => !x.is_must && !x.is_last);
        expect(rest).toHaveLength(count - 2);
        expect(rest.filter((x) => x.mode === 'mixed')).toHaveLength(mixed);
        expect(rest.filter((x) => x.mode === 'common')).toHaveLength(count - 2 - mixed);
        rest.forEach((x) => seen.add(x.body));
      }
    }
    // 특정 질문만 뽑히지 않고 전부 골고루 나온다
    expect(seen.size).toBe(rows.filter((x) => !x.is_must && !x.is_last).length);
  });

  it('마지막 질문은 "예"가 몇 명인지 보내지 않는다 (있었는지만)', async () => {
    const { players } = await room(['M', 'M', 'F', 'F'], 'mixed', 5);
    let s = await rpc('tm_start', auth(players[0]));
    for (let i = 0; i < 4; i++) {
      await voteAll(players, [true, true, true, true]);
      s = await rpc('tm_next', auth(players[0]));
    }
    s = await voteAll(players, [true, true, true, false]);
    expect(s.lastResult).toMatchObject({ yes: 1, total: 4, masked: true });
    expect(s.lastResult.canPeek).toBeUndefined();
    s = await rpc('tm_next', auth(players[0]));
    expect(s.history[4]).toMatchObject({ yes: 1, masked: true });
    expect(s.history[0].masked).toBeUndefined();
    const { rows } = await db.query(`select yes, peekable, yes_genders from truemask.results where masked`);
    for (const r of rows) {
      expect(r.yes).toBeLessThanOrEqual(1);
      expect(r.peekable).toBe(false);
      expect(r.yes_genders).toBeNull();
    }
  });

  it('질문이 없는 방 구성이면 시작할 수 없다', async () => {
    const { players } = await room(['M', 'M', 'M']);
    await db.query(`update truemask.questions set enabled = false where mode in ('male', 'common')`);
    try {
      await expect(rpc('tm_start', auth(players[0]))).rejects.toThrow(/남녀가 함께/);
    } finally {
      await db.query(`update truemask.questions set enabled = true where mode in ('male', 'common')`);
    }
  });

  it('질문이 설정보다 적으면 진행 표시는 실제 질문 수를 따른다', async () => {
    const { players } = await room(['M', 'M', 'M'], 'mixed', 8);
    await db.query(`update truemask.questions set enabled = false where mode = 'male'`);
    try {
      const { rows } = await db.query(`select count(*)::int n from truemask.questions where mode = 'common'`);
      const s = await rpc('tm_start', auth(players[0]));
      expect(s.questionCount).toBe(Math.min(8, rows[0].n));
    } finally {
      await db.query(`update truemask.questions set enabled = true where mode = 'male'`);
    }
  });

  it('설정은 방장만, 질문 수는 7~10으로 제한', async () => {
    const { players } = await room(['M', 'F']);
    await expect(rpc('tm_update_settings', { ...auth(players[1]), p_mode: 'male' })).rejects.toThrow(/방장/);
    let s = await rpc('tm_update_settings', { ...auth(players[0]), p_question_count: 20 });
    expect(s.questionCount).toBe(10);
    s = await rpc('tm_update_settings', { ...auth(players[0]), p_question_count: 5 });
    expect(s.questionCount).toBe(7);
    const made = await rpc('tm_create_room', { p_nickname: 'z', p_gender: 'M', p_mode: 'mixed', p_question_count: 5 });
    expect(made.state.questionCount).toBe(7);
    s = await rpc('tm_update_settings', { ...auth(players[0]), p_mode: 'male' });
    expect(s.mode).toBe('male');
    expect(s.questionCount).toBe(7);
  });

  it('상태 변화마다 신호 버전이 올라간다 (Realtime 트리거)', async () => {
    const { players, roomId } = await room(['M', 'F', 'M']);
    const v = async () =>
      (await db.query('select version from public.tm_room_signals where room_id = $1', [roomId])).rows[0].version;
    const before = Number(await v());
    await rpc('tm_start', auth(players[0]));
    expect(Number(await v())).toBeGreaterThan(before);
  });
});

describe('나가기 / 연결 끊김', () => {
  const goStale = (p: P, seconds: number) =>
    db.query(`update truemask.players set last_seen = now() - make_interval(secs => $2) where id = $1`, [p.id, seconds]);

  it('방장이 나가면 다음 사람이 방장', async () => {
    const { players } = await room(['M', 'F', 'M']);
    await rpc('tm_leave', auth(players[0]));
    const s = await rpc('tm_sync', auth(players[1]));
    expect(s.players.find((p: any) => p.isHost).nickname).toBe('p1');
  });

  it('투표 중 누군가 나가면 남은 사람만으로 자동 공개', async () => {
    const { players } = await room(['M', 'F', 'M', 'F']);
    await rpc('tm_start', auth(players[0]));
    await voteAll(players.slice(0, 3), [true, true, true]);
    await rpc('tm_leave', auth(players[3]));
    const s = await rpc('tm_sync', auth(players[0]));
    expect(s.phase).toBe('reveal');
    expect(s.lastResult).toMatchObject({ yes: 3, total: 3 });
  });

  it('3명 미만으로 줄면 대기실로', async () => {
    const { players } = await room(['M', 'F', 'M']);
    await rpc('tm_start', auth(players[0]));
    await rpc('tm_leave', auth(players[2]));
    expect((await rpc('tm_sync', auth(players[0]))).phase).toBe('lobby');
  });

  it('잠깐 끊기면 접속 끊김으로 표시되고, 다시 신호를 보내면 복귀', async () => {
    const { players } = await room(['M', 'F']);
    await goStale(players[1], 25);
    let s = await rpc('tm_sync', auth(players[0]));
    expect(s.players.find((p: any) => p.nickname === 'p1').connected).toBe(false);
    await rpc('tm_sync', auth(players[1]));
    s = await rpc('tm_sync', auth(players[0]));
    expect(s.players.find((p: any) => p.nickname === 'p1').connected).toBe(true);
  });

  it('폰이 1~2분 잠겨도 방에서 빠지지 않고 그대로 돌아온다', async () => {
    const { players } = await room(['M', 'F', 'M']);
    await rpc('tm_start', auth(players[0]));
    await goStale(players[2], 120);
    expect((await rpc('tm_sync', auth(players[0]))).players).toHaveLength(3);
    const back = await rpc('tm_sync', auth(players[2]));
    expect(back.phase).toBe('voting');
    expect(back.players).toHaveLength(3);
  });

  it('5분 넘게 끊기면 방에서 빠지고, 본인은 다시 못 들어온다', async () => {
    const { players } = await room(['M', 'F']);
    await goStale(players[1], 310);
    const s = await rpc('tm_sync', auth(players[0]));
    expect(s.players).toHaveLength(1);
    await expect(rpc('tm_sync', auth(players[1]))).rejects.toThrow(/나가졌/);
  });

  it('안 누른 사람이 폰을 잠갔으면 기다리지 않고 공개 (3명 이상 투표했을 때)', async () => {
    const { players } = await room(['M', 'F', 'M', 'F']);
    await rpc('tm_start', auth(players[0]));
    await voteAll(players.slice(0, 3), [true, false, true]);
    expect((await rpc('tm_sync', auth(players[0]))).phase).toBe('voting'); // 아직 접속 중이면 기다림
    await goStale(players[3], 25);
    const s = await rpc('tm_sync', auth(players[0]));
    expect(s.phase).toBe('reveal');
    expect(s.lastResult).toMatchObject({ yes: 2, total: 3 });
    // 돌아온 사람은 다음 질문부터 그대로 참여
    const n = await rpc('tm_next', auth(players[0]));
    expect(n.voterCount).toBe(4);
    await expect(rpc('tm_vote', { ...auth(players[3]), p_yes: true })).resolves.toBeTruthy();
  });

  it('끊긴 사람을 빼면 2명뿐이면 공개하지 않고 기다린다', async () => {
    const { players } = await room(['M', 'F', 'M']);
    await rpc('tm_start', auth(players[0]));
    await voteAll(players.slice(0, 2), [true, false]);
    await goStale(players[2], 25);
    expect((await rpc('tm_sync', auth(players[0]))).phase).toBe('voting');
  });

  it('결과 화면에서 방장 폰이 잠기면 접속 중인 사람에게 방장이 넘어가 게임이 이어진다', async () => {
    const { players } = await room(['M', 'F', 'M']);
    await rpc('tm_start', auth(players[0]));
    await voteAll(players, [true, false, true]);
    await goStale(players[0], 25);
    const s = await rpc('tm_sync', auth(players[1]));
    expect(s.players.find((p: any) => p.isHost).nickname).toBe('p1');
    await expect(rpc('tm_next', auth(players[1]))).resolves.toMatchObject({ phase: 'voting', questionIndex: 1 });
  });

  it('마지막 사람이 나가면 방이 삭제된다', async () => {
    const { players, roomId } = await room(['M']);
    await rpc('tm_leave', auth(players[0]));
    const { rows } = await db.query('select count(*)::int n from truemask.rooms where id = $1', [roomId]);
    expect(rows[0].n).toBe(0);
  });

  it('질문 시작 때 잠깐 끊겨 있던 사람도 투표할 수 있다 ("쉬기" 없음)', async () => {
    const { players } = await room(['M', 'F', 'M', 'F']);
    await goStale(players[3], 25);
    const s = await rpc('tm_start', auth(players[0]));
    expect(s.voterCount).toBe(4);
    await rpc('tm_sync', auth(players[3])); // 다시 연결됨
    await voteAll(players.slice(0, 3), [true, true, false]);
    const after = await rpc('tm_vote', { ...auth(players[3]), p_yes: true });
    expect(after.lastResult).toMatchObject({ yes: 3, total: 4 });
  });

  it('투표 중 방장이 앱을 아예 꺼서 5분 지나면 방에서 빠지고, 남은 사람 투표로 공개된다', async () => {
    const { players } = await room(['M', 'F', 'M', 'F']);
    await rpc('tm_start', auth(players[0]));
    await voteAll(players.slice(1), [true, false, true]);
    await goStale(players[0], 310);
    const s = await rpc('tm_sync', auth(players[1]));
    expect(s.players).toHaveLength(3);
    expect(s.players.find((p: any) => p.isHost).nickname).toBe('p1');
    expect(s.phase).toBe('reveal');
    expect(s.lastResult).toMatchObject({ yes: 2, total: 3 });
  });
});

describe('남용 방지 / 정리', () => {
  it('같은 IP에서 10분에 방 30개까지만 만들 수 있다', async () => {
    const ip = `198.51.100.${Math.floor(Math.random() * 250)}`;
    const args = { p_nickname: 'a', p_gender: 'M', p_mode: 'mixed', p_question_count: 5 };
    for (let i = 0; i < 30; i++) await rpc('tm_create_room', args, ip);
    await expect(rpc('tm_create_room', args, ip)).rejects.toThrow(/너무 자주/);
    await expect(rpc('tm_create_room', args, '203.0.113.9')).resolves.toBeTruthy(); // 다른 IP는 괜찮음
  });

  it('틀린 코드 입장 시도도 횟수에 포함되어 무작위 대입을 막는다', async () => {
    const ip = `192.0.2.${Math.floor(Math.random() * 250)}`;
    for (let i = 0; i < 300; i++) {
      const r = await rpc('tm_join_room', { p_code: 'ZZZZZ', p_nickname: 'a', p_gender: 'M' }, ip);
      expect(r.error).toMatch(/존재하지 않아요/);
    }
    await expect(rpc('tm_join_room', { p_code: 'ZZZZZ', p_nickname: 'a', p_gender: 'M' }, ip)).rejects.toThrow(/너무 많아요/);
  });

  it('10분 넘게 아무도 없는 방은 새 방이 만들어질 때 정리된다', async () => {
    const { roomId } = await room(['M', 'F']);
    await db.query(`update truemask.players set last_seen = now() - interval '11 minutes' where room_id = $1`, [roomId]);
    await room(['M']);
    const { rows } = await db.query('select count(*)::int n from truemask.rooms where id = $1', [roomId]);
    expect(rows[0].n).toBe(0);
  });
});
