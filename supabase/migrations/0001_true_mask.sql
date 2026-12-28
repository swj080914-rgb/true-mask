-- =====================================================================
-- 트루 마스크 (True Mask) — Supabase 스키마
--
-- Supabase 대시보드 > SQL Editor 에 이 파일 전체를 붙여넣고 Run 하세요.
-- 여러 번 실행해도 안전합니다 (질문 목록과 함수가 최신으로 갱신됨).
--
-- 보안 설계
--  * 게임 데이터(방, 참가자, 투표)는 API로 노출되지 않는 `truemask` 스키마에 있다.
--    앱(공개키)은 이 테이블을 직접 읽거나 쓸 수 없다.
--  * 앱은 public.tm_* 함수(RPC)만 호출할 수 있고, 함수는 집계 숫자만 돌려준다.
--  * 개별 투표(truemask.votes)는 결과 공개 즉시 삭제된다.
--  * 실시간 갱신은 public.tm_room_signals 의 version 숫자만 Realtime 으로 흘려보낸다.
-- =====================================================================

create schema if not exists truemask;
revoke all on schema truemask from public;

-- ---------------------------------------------------------------------
-- 테이블
-- ---------------------------------------------------------------------

create table if not exists truemask.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  mode text not null check (mode in ('mixed', 'male', 'female')),
  question_count int not null check (question_count between 5 and 10),
  phase text not null default 'lobby' check (phase in ('lobby', 'voting', 'reveal', 'finished')),
  questions text[] not null default '{}',
  question_index int not null default 0,
  host_id uuid,
  created_at timestamptz not null default now()
);

create table if not exists truemask.players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references truemask.rooms (id) on delete cascade,
  secret uuid not null default gen_random_uuid(), -- 이 참가자 본인만 아는 토큰
  nickname text not null,
  gender text not null check (gender in ('M', 'F')),
  joined_at timestamptz not null default clock_timestamp(),
  last_seen timestamptz not null default now(),
  is_voter boolean not null default false, -- 이번 질문에 투표해야 하는 사람
  unique (room_id, nickname)
);
create index if not exists players_room_idx on truemask.players (room_id);
-- 평생권(GOLD MASK)을 가진 참가자. 이 사람 본인에게만 혼성 게임의 "남녀 섞임" 여부가 항상 보인다.
alter table truemask.players add column if not exists lifetime boolean not null default false;
-- 이번 판 1회권을 산 참가자. 이 사람 본인에게만 이번 판 모든 질문이 보인다 (판이 바뀌면 꺼짐).
alter table truemask.players add column if not exists game_pass boolean not null default false;
-- 예전 구조(방 전체에 공개)의 흔적 정리: 이제 공개는 산 사람 본인에게만 적용된다
alter table truemask.rooms drop column if exists premium;
alter table truemask.rooms drop column if exists lifetime_on;
alter table truemask.rooms drop column if exists picks;
alter table truemask.rooms drop column if exists ad_pick;
-- 고를 수 있는 질문 수는 7~10개 (tm_create_room · tm_update_settings 에서 제한).
-- 5·6개는 범위를 바꾸기 전에 만들어진 방 때문에 테이블에서만 허용한다.
alter table truemask.rooms drop constraint if exists rooms_question_count_check;
alter table truemask.rooms add constraint rooms_question_count_check check (question_count between 5 and 10);

-- 개별 투표. 결과 공개 순간 삭제되며, 어떤 API 로도 조회할 수 없다.
create table if not exists truemask.votes (
  player_id uuid primary key references truemask.players (id) on delete cascade,
  room_id uuid not null references truemask.rooms (id) on delete cascade,
  yes boolean not null
);

-- 공개된 결과 (집계 숫자만)
create table if not exists truemask.results (
  room_id uuid not null references truemask.rooms (id) on delete cascade,
  idx int not null,
  question text not null,
  yes int not null,
  total int not null,
  -- 혼성 게임에서 "예"를 누른 사람 중 남녀가 모두 있는지: both / one ("예"가 0명이거나 혼성이 아니면 null)
  -- 남녀 인원 숫자는 저장하지 않는다.
  yes_genders text check (yes_genders in ('both', 'one')),
  -- 사서 볼 만한 질문인지 (방 구성만으로 답이 뻔한 질문은 팔지 않는다)
  peekable boolean not null default false,
  gender_hidden boolean not null default false,
  primary key (room_id, idx)
);
alter table truemask.results add column if not exists yes_genders text check (yes_genders in ('both', 'one'));
-- 마지막 고정 질문처럼 숫자를 숨기는 결과. yes 에는 "예"가 있었는지(1) 없었는지(0)만 남긴다.
alter table truemask.results add column if not exists masked boolean not null default false;
alter table truemask.results add column if not exists peekable boolean not null default false;
alter table truemask.results drop column if exists male_yes;
alter table truemask.results drop column if exists female_yes;

-- 광고를 보고 질문 하나를 연 기록. 연 사람 본인에게만 보인다.
create table if not exists truemask.peeks (
  player_id uuid not null references truemask.players (id) on delete cascade,
  room_id uuid not null references truemask.rooms (id) on delete cascade,
  idx int not null,
  primary key (player_id, idx)
);

-- 질문 목록. 질문 추가·수정은 아래 "질문 데이터" 목록에서 한다 (대시보드에서 추가하면 다시 실행할 때 지워짐).
-- enabled 끄기만 대시보드에서 해도 유지된다.
create table if not exists truemask.questions (
  id serial primary key,
  mode text not null check (mode in ('common', 'mixed', 'male', 'female')),
  body text not null,
  enabled boolean not null default true,
  unique (mode, body)
);
-- 매 판 마지막에 고정으로 나오는 질문 (랜덤으로는 뽑히지 않는다)
alter table truemask.questions add column if not exists is_last boolean not null default false;
-- 그 모드의 게임이면 매 판 꼭 나오는 질문 (순서는 랜덤)
alter table truemask.questions add column if not exists is_must boolean not null default false;

-- 같은 IP에서 짧은 시간에 너무 많이 방을 만들거나 입장 시도하는 것을 막기 위한 기록 (1시간 뒤 삭제)
create table if not exists truemask.rate_events (
  ip text not null,
  action text not null,
  at timestamptz not null default now()
);
create index if not exists rate_events_idx on truemask.rate_events (ip, action, at);

create table if not exists truemask.config (
  key text primary key,
  value text not null
);
-- 출시 전에는 'false' 로 바꾸고 실제 결제 검증(Edge Function)을 붙이세요.
insert into truemask.config values ('allow_mock_premium', 'true') on conflict do nothing;

-- 한 번 쓴 1회권 결제 영수증·광고 확인 토큰. 같은 것으로 두 번 여는 것을 막는다 (방이 지워져도 남김).
create table if not exists truemask.premium_receipts (
  receipt text primary key,
  room_id uuid,
  used_at timestamptz not null default now()
);

-- 끝난 게임의 보관본: 방을 나간 뒤에도(예: 학교에서 하고 집에 와서) 직전 게임 결과를 다시 보고
-- 광고·1회권으로 열 수 있게, 최종 결과를 7일 동안 따로 보관한다 (sweep 이 지움).
-- 닉네임·성별·방 코드는 남기지 않는다. 결과는 results 와 같은 집계 숫자와 남녀 섞임(both/one)뿐이다.
create table if not exists truemask.archives (
  id uuid primary key default gen_random_uuid(),
  mode text not null check (mode in ('mixed', 'male', 'female')),
  -- 게임이 끝날 때 방에 남자나 여자가 1명뿐이었는지 (그러면 결제·광고를 막는다)
  lonely boolean not null,
  finished_at timestamptz not null default now()
);
-- results 와 같은 모양 (archive_id 자리만 다름). results 에 칸을 더하면 여기도 같이 더한다.
create table if not exists truemask.archive_results (
  archive_id uuid not null references truemask.archives (id) on delete cascade,
  idx int not null,
  question text not null,
  yes int not null,
  total int not null,
  yes_genders text check (yes_genders in ('both', 'one')),
  peekable boolean not null default false,
  gender_hidden boolean not null default false,
  masked boolean not null default false,
  primary key (archive_id, idx)
);
-- 게임이 끝날 때 방에 있던 참가자 자리. 참가자 id 와 비밀 토큰이 그대로라 방을 나간 뒤에도 본인만 볼 수 있다.
create table if not exists truemask.archive_seats (
  archive_id uuid not null references truemask.archives (id) on delete cascade,
  player_id uuid not null,
  secret uuid not null,
  game_pass boolean not null default false, -- 이 판 1회권을 샀는지 (방에서 샀든 나중에 샀든)
  primary key (archive_id, player_id)
);
create index if not exists archive_seats_player_idx on truemask.archive_seats (player_id);
-- 광고로 연 질문 (방에서 열었든 나중에 열었든)
create table if not exists truemask.archive_peeks (
  archive_id uuid not null,
  player_id uuid not null,
  idx int not null,
  primary key (archive_id, player_id, idx),
  foreign key (archive_id, player_id) references truemask.archive_seats (archive_id, player_id) on delete cascade
);
-- 방에서 지금 보여주는 최종 결과의 보관본
alter table truemask.rooms add column if not exists archive_id uuid references truemask.archives (id) on delete set null;
-- 게임이 끝나는 순간 방에 남자나 여자가 1명뿐이었는지. 그 뒤에 누가 나가도 바뀌지 않는다 (결제·광고 막기에 쓴다)
alter table truemask.rooms add column if not exists lonely boolean not null default false;

-- 앱이 Realtime 으로 구독하는 유일한 테이블. 방 id 와 버전 숫자만 있다.
create table if not exists public.tm_room_signals (
  room_id uuid primary key references truemask.rooms (id) on delete cascade,
  version bigint not null default 0
);

-- ---------------------------------------------------------------------
-- 권한: truemask 스키마는 완전히 잠그고, 신호 테이블은 읽기만 허용
-- ---------------------------------------------------------------------

alter table truemask.rooms enable row level security;
alter table truemask.players enable row level security;
alter table truemask.votes enable row level security;
alter table truemask.results enable row level security;
alter table truemask.questions enable row level security;
alter table truemask.config enable row level security;
alter table truemask.rate_events enable row level security;
alter table truemask.premium_receipts enable row level security;
alter table truemask.peeks enable row level security;
alter table truemask.archives enable row level security;
alter table truemask.archive_results enable row level security;
alter table truemask.archive_seats enable row level security;
alter table truemask.archive_peeks enable row level security;
alter table public.tm_room_signals enable row level security;

revoke all on all tables in schema truemask from public, anon, authenticated;
revoke all on public.tm_room_signals from public, anon, authenticated;
grant select on public.tm_room_signals to anon, authenticated;

drop policy if exists "signals are readable" on public.tm_room_signals;
create policy "signals are readable" on public.tm_room_signals
  for select to anon, authenticated using (true);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tm_room_signals'
     ) then
    alter publication supabase_realtime add table public.tm_room_signals;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 질문 데이터
-- ---------------------------------------------------------------------

-- 이 목록이 질문의 전부다. 다시 실행하면 목록에 없는 질문은 지워진다
-- (대시보드에서 추가한 질문도 지워지므로, 질문을 추가할 때는 이 목록에 넣는다).
-- common 은 모든 방에, mixed 는 남녀가 섞인 방에만 나온다. 세 번째 값이 true 면 매 판 마지막 고정 질문,
-- 네 번째 값이 true 면 매 판 꼭 나오는 질문 (순서는 랜덤).
with seed (mode, body, is_last, is_must) as (values
  ('mixed', '나는 이 방에 좋아하는 사람이 있다.', false, true),
  ('mixed', '나는 지금 우리 중 한 명 이상에게 끌린다.', false, false),
  ('mixed', '나는 이 방에 있는 사람 중에 이상형이 있다.', false, false),
  ('mixed', '이 방에 있는 사람과 사귀게 된다면, 꽤 잘 맞을 것 같은 사람이 있다.', false, false),
  ('mixed', '이 방에 "얘랑 사귀면 매일 웃을 것 같다" 싶은 사람이 있다.', false, false),
  ('mixed', '이 방에 "얘가 나한테 관심 있는 것처럼 느껴졌던 적이 있다" 싶은 사람이 있다.', false, false),
  -- 위의 "이 방에 좋아하는 사람"과는 다른 질문이다 (방 밖의 사람도 포함). 혼성에서 둘 다 나올 수 있다
  ('common', '나는 지금 좋아하는 사람이 있다.', false, false),
  ('common', '나는 첫눈에 반한 적이 있다.', false, false),
  ('common', '나는 첫사랑을 아직 못 잊었다.', false, false),
  ('common', '나는 전 여자친구(전 남자친구)의 인스타를 몰래 훔쳐본 적이 있다.', false, false),
  ('common', '나는 전 애인에게 미련이 남아 있다.', false, false),
  ('common', '나는 친구의 애인을 좋아한 적이 있다.', false, false),
  ('common', '이 방에 "얘는 진짜 괜찮아서 내 주변에 소개해주고 싶다" 싶은 사람이 있다.', false, false),
  ('common', '이 방에서 "첫인상이 제일 좋았던 사람은 나일 것 같다"고 생각한다.', false, false),
  ('common', '이 방에 있는 사람들 중, "내가 마음만 먹으면 제일 빨리 연애할 수 있다"고 생각한다.', false, false),
  ('common', '이 방에서 "내가 제일 인기가 많을 것 같다"고 생각한다.', false, false),
  ('common', '나는 오늘 게임하면서 거짓말한 적이 있다.', true, false)
),
added as (
  insert into truemask.questions (mode, body, is_last, is_must)
  select mode, body, is_last, is_must from seed
  on conflict (mode, body) do update set is_last = excluded.is_last, is_must = excluded.is_must
)
delete from truemask.questions q
where not exists (select 1 from seed s where s.mode = q.mode and s.body = q.body);

-- =====================================================================
-- 내부 함수 (truemask 스키마 — 앱에서 직접 호출 불가)
-- =====================================================================

-- 앱은 화면을 만지지 않아도 8초마다 자동으로 신호(하트비트)를 보낸다.
-- 이 시간 안에 신호가 있었으면 접속 중으로 본다
create or replace function truemask.online_since() returns timestamptz
language sql stable set search_path = truemask, pg_temp
as $$ select now() - interval '20 seconds' $$;

-- 이 시간 넘게 신호가 없으면(앱 종료, 오래 자리 비움) 방에서 내보낸다.
-- 폰 화면이 꺼지거나 카톡 하러 잠깐 나가도 신호가 멈추므로 넉넉하게 잡는다.
-- 그 사이 게임은 멈추지 않는다: 끊긴 사람은 투표를 기다리지 않고(maybe_reveal), 방장이면 넘어간다(enter).
create or replace function truemask.gone_before() returns timestamptz
language sql stable set search_path = truemask, pg_temp
as $$ select now() - interval '5 minutes' $$;

create or replace function truemask.fail(msg text) returns void
language plpgsql set search_path = truemask, pg_temp
as $$ begin raise exception using message = msg, errcode = 'P0001'; end $$;

create or replace function truemask.bump(p_room uuid) returns void
language sql set search_path = truemask, pg_temp
as $$ update public.tm_room_signals set version = version + 1 where room_id = p_room $$;

-- 요청한 사람의 IP (Supabase API 를 거친 요청에만 있음)
create or replace function truemask.client_ip() returns text
language plpgsql stable set search_path = truemask, pg_temp
as $$
declare h json;
begin
  h := nullif(current_setting('request.headers', true), '')::json;
  return nullif(btrim(coalesce(
    h ->> 'cf-connecting-ip',
    h ->> 'x-real-ip',
    split_part(h ->> 'x-forwarded-for', ',', 1)
  )), '');
exception when others then
  return null;
end $$;

-- 같은 IP에서 window 동안 max 번 넘게 하면 거절. 허용되면 기록을 남긴다.
create or replace function truemask.rate_limited(p_action text, p_max int, p_window interval) returns boolean
language plpgsql set search_path = truemask, pg_temp
as $$
declare v_ip text := client_ip();
begin
  if v_ip is null then return false; end if;
  if (select count(*) from rate_events e where e.ip = v_ip
        and e.action = p_action and e.at > now() - p_window) >= p_max then
    return true;
  end if;
  insert into rate_events (ip, action) values (v_ip, p_action);
  return false;
end $$;

-- 버려진 방(10분 넘게 아무 신호 없음)과 오래된 기록 정리
create or replace function truemask.sweep() returns void
language sql set search_path = truemask, pg_temp
as $$
  delete from rooms r
  where r.created_at < now() - interval '1 day'
     or not exists (select 1 from players p where p.room_id = r.id and p.last_seen > now() - interval '10 minutes');
  delete from rate_events where at < now() - interval '1 hour';
  delete from archives where finished_at < now() - interval '7 days';
$$;

create or replace function truemask.clean_nickname(n text) returns text
language sql immutable set search_path = truemask, pg_temp
as $$
  select case when char_length(c) between 1 and 12 then c end
  from (select regexp_replace(btrim(coalesce(n, '')), '\s+', ' ', 'g') as c) t
$$;

create or replace function truemask.reset_lobby(p_room uuid) returns void
language plpgsql set search_path = truemask, pg_temp
as $$
begin
  update rooms set phase = 'lobby', questions = '{}', question_index = 0, archive_id = null, lonely = false where id = p_room;
  delete from votes where room_id = p_room;
  delete from results where room_id = p_room;
  -- 1회권과 광고로 연 질문은 "이번 판"에만 적용되므로 새 판을 위해 대기실로 돌아가면 꺼진다
  delete from peeks where room_id = p_room;
  update players set is_voter = false, game_pass = false where room_id = p_room;
end $$;

create or replace function truemask.begin_question(p_room uuid) returns void
language plpgsql set search_path = truemask, pg_temp
as $$
begin
  update rooms set phase = 'voting' where id = p_room;
  delete from votes where room_id = p_room;
  -- 방에 있는 모두가 투표 대상. 연결이 끊긴 사람은 30초 뒤 방에서 나가지면서 자동으로 빠진다.
  update players set is_voter = true where room_id = p_room;
end $$;

-- 결과 공개: 집계만 저장하고 개별 투표는 삭제
create or replace function truemask.reveal(p_room uuid) returns void
language plpgsql set search_path = truemask, pg_temp
as $$
declare
  r rooms;
  c record;
  safe boolean;
  hide boolean;
begin
  select * into r from rooms where id = p_room;
  -- 마지막 고정 질문은 "예"가 몇 명인지 남기지 않는다 (있었는지만). 범인 찾기가 시작되지 않게.
  hide := exists (select 1 from questions where is_last and body = r.questions[r.question_index + 1]);
  select
    count(*)::int as total,
    count(*) filter (where v.yes)::int as yes,
    count(*) filter (where p.gender = 'M')::int as n_m,
    count(*) filter (where p.gender = 'M' and v.yes)::int as y_m,
    count(*) filter (where p.gender = 'F')::int as n_f,
    count(*) filter (where p.gender = 'F' and v.yes)::int as y_f
  into c
  from votes v join players p on p.id = v.player_id
  where v.room_id = p_room;

  -- 성별 정보는 "예"에 남녀가 모두 있는지(both / one)만 저장한다. 남녀 인원 숫자는 남기지 않는다.
  -- 한 성별 투표자가 1명뿐이면 그 사람 답이 드러나므로 숨긴다 (gender_hidden).
  -- 결제 여부와 상관없이 저장해 두고, 앱에 보낼 때(state) 그 사람이 샀는지로 가린다.
  -- 그래야 나중에 사도 지나간 질문까지 볼 수 있다.
  safe := (c.n_m = 0 or c.n_m >= 2) and (c.n_f = 0 or c.n_f >= 2);

  insert into results (room_id, idx, question, yes, total, yes_genders, peekable, gender_hidden, masked)
  values (
    p_room, r.question_index, r.questions[r.question_index + 1],
    case when hide then least(c.yes, 1) else c.yes end, c.total,
    case when not hide and r.mode = 'mixed' and safe and c.yes > 0
         then case when c.y_m > 0 and c.y_f > 0 then 'both' else 'one' end end,
    -- 사서 볼 만한 질문: 남녀 모두 2명 이상 투표했고, 방 구성만으로 답이 뻔하지 않을 때.
    --  "예"가 1명이면 당연히 한쪽, "예"가 한 성별 인원보다 많으면 당연히 남녀 모두라서 팔지 않는다.
    not hide and r.mode = 'mixed' and safe and c.n_m >= 2 and c.n_f >= 2 and c.yes >= 2 and c.yes <= greatest(c.n_m, c.n_f),
    not hide and r.mode = 'mixed' and not safe,
    hide
  )
  on conflict (room_id, idx) do update set
    question = excluded.question, yes = excluded.yes, total = excluded.total,
    yes_genders = excluded.yes_genders, peekable = excluded.peekable, gender_hidden = excluded.gender_hidden,
    masked = excluded.masked;

  delete from votes where room_id = p_room;
  update players set is_voter = false where room_id = p_room;
  update rooms set phase = 'reveal' where id = p_room;
end $$;

create or replace function truemask.maybe_reveal(p_room uuid) returns void
language plpgsql set search_path = truemask, pg_temp
as $$
declare
  n_voters int;
  n_voted int;
begin
  if (select phase from rooms where id = p_room) <> 'voting' then return; end if;
  select count(*) into n_voters from players where room_id = p_room and is_voter;
  select count(*) into n_voted from votes v join players p on p.id = v.player_id
    where v.room_id = p_room and p.is_voter;
  -- 모두 투표했거나, 아직 안 한 사람이 전부 연결이 끊긴 상태(폰 잠김 등)면 공개한다.
  -- 익명성을 위해 끊긴 사람을 빼고 공개할 때는 3명 이상 투표했어야 한다.
  if n_voters > 0 and n_voted >= n_voters then
    perform reveal(p_room);
  elsif n_voted >= 3 and not exists (
    select 1 from players p where p.room_id = p_room and p.is_voter and p.last_seen > online_since()
      and not exists (select 1 from votes v where v.player_id = p.id)
  ) then
    perform reveal(p_room);
  end if;
end $$;

-- 참가자가 빠진 뒤 정리: 방장 넘기기, 인원 부족 시 대기실, 남은 사람으로 자동 공개
create or replace function truemask.after_removal(p_room uuid) returns void
language plpgsql set search_path = truemask, pg_temp
as $$
declare
  r rooms;
  n int;
begin
  select * into r from rooms where id = p_room;
  if not found then return; end if;
  select count(*) into n from players where room_id = p_room;
  if n = 0 then
    delete from rooms where id = p_room;
    return;
  end if;
  if not exists (select 1 from players where id = r.host_id) then
    update rooms set host_id = (
      select id from players where room_id = p_room
      order by (last_seen > online_since()) desc, joined_at
      limit 1
    ) where id = p_room;
  end if;
  if r.phase in ('voting', 'reveal') and n < 3 then
    perform reset_lobby(p_room);
  elsif r.phase = 'voting' then
    perform maybe_reveal(p_room);
  end if;
end $$;

-- 오래 연결이 끊긴 참가자 정리
create or replace function truemask.cleanup(p_room uuid) returns void
language plpgsql set search_path = truemask, pg_temp
as $$
declare
  removed int;
begin
  delete from players where room_id = p_room and last_seen < gone_before();
  get diagnostics removed = row_count;
  if removed > 0 then
    perform after_removal(p_room);
    perform bump(p_room);
  end if;
end $$;

-- 누가 폰을 잠가도 게임이 멈추지 않게: 방장이 끊겼으면 접속 중인 사람에게 넘기고,
-- 안 누른 사람이 모두 끊긴 상태면 남은 투표로 공개한다. 모든 요청(하트비트 포함)마다 확인한다.
create or replace function truemask.keep_going(p_room uuid) returns void
language plpgsql set search_path = truemask, pg_temp
as $$
declare
  r rooms;
  v_new uuid;
begin
  select * into r from rooms where id = p_room;
  if not found then return; end if;
  if not exists (select 1 from players where id = r.host_id and last_seen > online_since()) then
    select id into v_new from players
     where room_id = p_room and last_seen > online_since()
     order by joined_at limit 1;
    if v_new is not null and v_new is distinct from r.host_id then
      update rooms set host_id = v_new where id = p_room;
      perform bump(p_room);
    end if;
  end if;
  if r.phase = 'voting' then
    perform maybe_reveal(p_room);
    if (select phase from rooms where id = p_room) <> 'voting' then perform bump(p_room); end if;
  end if;
end $$;

-- 호출자 확인 + 방 잠금 + 하트비트 + 정리. 모든 공개 함수의 입구.
create or replace function truemask.enter(p_player uuid, p_secret uuid) returns truemask.players
language plpgsql set search_path = truemask, pg_temp
as $$
declare
  p players;
  room uuid;
  was_offline boolean;
begin
  select room_id into room from players where id = p_player and secret = p_secret;
  if room is null then
    raise exception using message = '연결이 끊겨서 방에서 나가졌어요.', errcode = 'P0001', hint = 'gone';
  end if;
  perform 1 from rooms where id = room for update; -- 같은 방 요청은 한 번에 하나씩
  select * into p from players where id = p_player;
  if not found then
    raise exception using message = '연결이 끊겨서 방에서 나가졌어요.', errcode = 'P0001', hint = 'gone';
  end if;
  was_offline := p.last_seen <= online_since();
  update players set last_seen = now() where id = p_player;
  perform cleanup(room);
  if was_offline then perform bump(room); end if;
  perform keep_going(room);
  return p;
end $$;

create or replace function truemask.assert_host(p truemask.players) returns truemask.rooms
language plpgsql set search_path = truemask, pg_temp
as $$
declare r rooms;
begin
  select * into r from rooms where id = p.room_id;
  if r.host_id is distinct from p.id then perform fail('방장만 할 수 있어요.'); end if;
  return r;
end $$;

-- 방에 남자나 여자가 딱 1명뿐인지. 이러면 성별 인원이 그 사람 답을 드러내므로 성별 공개를 하지 않는다.
create or replace function truemask.lonely_gender(r truemask.rooms) returns boolean
language sql stable set search_path = truemask, pg_temp
as $$
  select count(*) filter (where gender = 'M') = 1 or count(*) filter (where gender = 'F') = 1
  from players p where p.room_id = r.id
$$;

-- 예전 구조(방 전체 공개)의 함수 정리
drop function if exists truemask.has_lifetime(truemask.rooms);
drop function if exists truemask.premium_on(truemask.rooms);
drop function if exists truemask.purchase_status(truemask.rooms);
drop function if exists truemask.picking(truemask.rooms);
drop function if exists truemask.picks_left(truemask.rooms);
drop function if exists truemask.ad_available(truemask.rooms);
drop function if exists truemask.result_json(truemask.results);
drop function if exists truemask.result_json(truemask.results, boolean);
drop function if exists truemask.result_json(truemask.results, boolean, boolean);
drop function if exists truemask.state(uuid);

-- 이 참가자가 이번 판 모든 질문의 "남녀 섞임"을 볼 수 있는지 (GOLD MASK 또는 이번 판 1회권). 본인에게만 적용.
-- 게임 중에는 아무것도 보여주지 않는다: 모든 질문이 끝난 최종 결과에서만.
create or replace function truemask.has_pass(r truemask.rooms, p truemask.players) returns boolean
language sql stable set search_path = truemask, pg_temp
as $$ select r.mode = 'mixed' and r.phase = 'finished' and (p.lifetime or p.game_pass) $$;

-- 이 참가자의 결제 칸 상태: none(안 보임) / open(살 수 있음) / blocked(회색으로 막힘)
-- 혼성 게임의 최종 결과에서만 열린다 (게임 중에는 팔지 않는다). 이미 다 볼 수 있는 사람에겐 안 보인다.
create or replace function truemask.purchase_status(r truemask.rooms, p truemask.players) returns text
language sql stable set search_path = truemask, pg_temp
as $$
  select case
    when r.mode <> 'mixed' or r.phase <> 'finished' then 'none'
    -- 방에 남자나 여자가 1명뿐이면 그 사람 답이 드러날 수 있으므로 결제 자체를 막는다.
    -- GOLD MASK를 가진 사람에게도 'blocked'를 보내서 이번 판은 안 된다고 알려준다.
    when r.lonely then 'blocked'
    when has_pass(r, p) then 'none'
    -- 열어 볼 만한 질문이 하나도 없으면(예: 전부 "예" / 전부 "아니오") 팔지 않는다. 돈 내고 볼 게 없으므로.
    when not exists (select 1 from results x where x.room_id = r.id and x.peekable) then 'none'
    else 'open'
  end
$$;

-- 결과 하나를 이 참가자에게 보여줄 모양으로.
-- p_see: 이 사람이 산 질문(또는 패스가 있음) / p_offer: 이 사람이 살 수 있는 상태
create or replace function truemask.result_json(x truemask.results, p_see boolean, p_offer boolean) returns jsonb
language sql stable set search_path = truemask, pg_temp
as $$
  select jsonb_build_object('question', x.question, 'yes', x.yes, 'total', x.total)
    || case when x.masked then jsonb_build_object('masked', true) else '{}'::jsonb end
    || case
         when x.gender_hidden and (p_see or p_offer) then jsonb_build_object('genderHidden', true)
         when p_see and x.yes_genders is not null then jsonb_build_object('yesGenders', x.yes_genders)
         when p_offer and x.peekable then jsonb_build_object('canPeek', true)
         else '{}'::jsonb
       end
$$;

create or replace function truemask.sees(r truemask.rooms, p truemask.players, x truemask.results) returns boolean
language sql stable set search_path = truemask, pg_temp
as $$
  select r.mode = 'mixed' and r.phase = 'finished' and (
    has_pass(r, p) or exists (select 1 from peeks k where k.player_id = p.id and k.idx = x.idx)
  )
$$;

-- 앱으로 보내는 방 상태 (요청한 참가자 기준).
-- 개별 투표 내용과 성별은 절대 포함하지 않는다. 누가 무엇을 샀는지도 다른 사람에게 보내지 않는다:
-- 결제·광고 관련 값(myPass, purchase, yesGenders, canPeek)은 요청한 본인 것만 담긴다.
create or replace function truemask.state(p_room uuid, p_player uuid) returns jsonb
language sql stable set search_path = truemask, pg_temp
as $$
  select jsonb_build_object(
    'roomId', r.id,
    'version', (select version from public.tm_room_signals s where s.room_id = r.id),
    'code', r.code,
    'mode', r.mode,
    -- 시작한 뒤에는 실제로 뽑힌 질문 수 (질문이 설정보다 적은 방 구성일 수 있다)
    'questionCount', case when r.phase = 'lobby' then r.question_count
                          else coalesce(array_length(r.questions, 1), r.question_count) end,
    'myPass', case when has_pass(r, me) then case when me.lifetime then 'lifetime' else 'oneGame' end end,
    'purchase', purchase_status(r, me),
    -- 이번 판에 광고로 이미 질문을 열었는지 (광고는 한 사람당 한 판에 1개만)
    'adUsed', exists (select 1 from peeks k where k.player_id = me.id),
    'phase', r.phase,
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'nickname', p.nickname,
        'isHost', p.id = r.host_id,
        'connected', p.last_seen > online_since(),
        'hasVoted', exists (select 1 from votes v where v.player_id = p.id)
      ) order by p.joined_at)
      from players p where p.room_id = r.id
    ), '[]'::jsonb),
    'questionIndex', r.question_index,
    'currentQuestion', case when r.phase = 'lobby' then null else r.questions[r.question_index + 1] end,
    'votedCount', (select count(*) from votes v where v.room_id = r.id),
    'voterCount', (select count(*) from players p where p.room_id = r.id and p.is_voter),
    'lastResult', case when r.phase in ('reveal', 'finished') then (
      select result_json(x, sees(r, me, x), purchase_status(r, me) = 'open')
      from results x where x.room_id = r.id and x.idx = r.question_index
    ) end,
    'history', case when r.phase = 'finished' then coalesce((
      select jsonb_agg(result_json(x, sees(r, me, x), purchase_status(r, me) = 'open') order by x.idx)
      from results x where x.room_id = r.id
    ), '[]'::jsonb) else '[]'::jsonb end
  )
  from rooms r, players me where r.id = p_room and me.id = p_player and me.room_id = r.id
$$;

-- 게임이 끝나는 순간 최종 결과를 보관한다 (tm_next)
create or replace function truemask.archive_game(p_room uuid) returns void
language plpgsql set search_path = truemask, pg_temp
as $$
declare
  r rooms;
  a uuid;
begin
  select * into r from rooms where id = p_room;
  insert into archives (mode, lonely) values (r.mode, r.lonely) returning id into a;
  insert into archive_results (archive_id, idx, question, yes, total, yes_genders, peekable, gender_hidden, masked)
    select a, idx, question, yes, total, yes_genders, peekable, gender_hidden, masked
    from results where room_id = p_room;
  insert into archive_seats (archive_id, player_id, secret)
    select a, id, secret from players where room_id = p_room;
  update rooms set archive_id = a where id = p_room;
end $$;

-- 평생권(GOLD MASK) 확인. 보관본은 방 밖에서 보므로 볼 때마다 앱이 함께 보낸다.
-- TODO(출시): RevenueCat 확인으로 교체 (tm_claim_lifetime 과 같이)
create or replace function truemask.lifetime_ok(p_lifetime text) returns boolean
language sql stable set search_path = truemask, pg_temp
as $$ select coalesce((select value from config where key = 'allow_mock_premium') = 'true' and p_lifetime = 'mock-lifetime', false) $$;

-- 보관본에서 이 사람의 결제 칸 (purchase_status 와 같은 규칙. 방 구성은 게임이 끝날 때 기준)
create or replace function truemask.archive_purchase(a truemask.archives, st truemask.archive_seats, p_life boolean) returns text
language sql stable set search_path = truemask, pg_temp
as $$
  select case
    when a.mode <> 'mixed' then 'none'
    when a.lonely then 'blocked'
    when p_life or st.game_pass then 'none'
    when not exists (select 1 from archive_results x where x.archive_id = a.id and x.peekable) then 'none'
    else 'open'
  end
$$;

-- 보관본을 앱의 방 상태(RoomState)와 같은 모양으로. 최종 결과 화면을 그대로 쓰기 위해서다.
create or replace function truemask.archive_state(a truemask.archives, st truemask.archive_seats, p_life boolean) returns jsonb
language sql stable set search_path = truemask, pg_temp
as $$
  select jsonb_build_object(
    'roomId', a.id,
    'version', 0,
    'code', '',
    'mode', a.mode,
    'questionCount', (select count(*) from archive_results x where x.archive_id = a.id),
    'myPass', case when a.mode = 'mixed' and not a.lonely then
                case when p_life then 'lifetime' when st.game_pass then 'oneGame' end end,
    'purchase', archive_purchase(a, st, p_life),
    'adUsed', exists (select 1 from archive_peeks k where k.archive_id = a.id and k.player_id = st.player_id),
    'phase', 'finished',
    'players', '[]'::jsonb,
    'questionIndex', 0,
    'currentQuestion', null,
    'votedCount', 0,
    'voterCount', 0,
    'lastResult', null,
    'finishedAt', a.finished_at,
    'history', coalesce((
      select jsonb_agg(result_json(
        jsonb_populate_record(null::truemask.results, to_jsonb(x) || jsonb_build_object('room_id', x.archive_id)),
        a.mode = 'mixed' and not a.lonely and (p_life or st.game_pass or exists (
          select 1 from archive_peeks k where k.archive_id = a.id and k.player_id = st.player_id and k.idx = x.idx)),
        archive_purchase(a, st, p_life) = 'open'
      ) order by x.idx)
      from archive_results x where x.archive_id = a.id
    ), '[]'::jsonb)
  )
$$;

-- 내부 함수는 앱에서 호출할 수 없게 잠근다
revoke all on all functions in schema truemask from public, anon, authenticated;

-- =====================================================================
-- 공개 함수 (앱이 공개키로 호출하는 RPC)
-- =====================================================================

create or replace function public.tm_create_room(
  p_nickname text, p_gender text, p_mode text, p_question_count int
) returns jsonb
language plpgsql security definer set search_path = truemask, pg_temp
as $$
declare
  nick text := clean_nickname(p_nickname);
  chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- 헷갈리는 0/O, 1/I 제외
  new_code text;
  room_id uuid;
  p players;
begin
  if nick is null then perform fail('닉네임을 1~12자로 입력해 주세요.'); end if;
  if p_gender is null or p_gender not in ('M', 'F') then perform fail('성별을 선택해 주세요.'); end if;
  -- p_mode 는 예전 앱과의 호환용. 실제 모드는 게임을 시작할 때 참가자 성별 구성으로 정해진다 (tm_start).

  perform sweep();
  -- 학교처럼 여러 팀이 같은 와이파이(같은 IP)를 쓰는 경우를 생각해 넉넉하게 둔다
  if rate_limited('create', 30, interval '10 minutes') then
    perform fail('방을 너무 자주 만들었어요. 몇 분 뒤에 다시 시도해 주세요.');
  end if;

  loop
    new_code := (
      select string_agg(substr(chars, 1 + floor(random() * length(chars))::int, 1), '')
      from generate_series(1, 5)
    );
    exit when not exists (select 1 from rooms where code = new_code);
  end loop;

  insert into rooms (code, mode, question_count)
  values (new_code, case when p_mode in ('mixed', 'male', 'female') then p_mode else 'mixed' end,
          least(10, greatest(7, coalesce(p_question_count, 7))))
  returning id into room_id;
  insert into players (room_id, nickname, gender) values (room_id, nick, p_gender) returning * into p;
  update rooms set host_id = p.id where id = room_id;
  insert into public.tm_room_signals (room_id) values (room_id);

  return jsonb_build_object('playerId', p.id, 'secret', p.secret, 'state', state(room_id, p.id));
end $$;

create or replace function public.tm_join_room(p_code text, p_nickname text, p_gender text) returns jsonb
language plpgsql security definer set search_path = truemask, pg_temp
as $$
declare
  nick text := clean_nickname(p_nickname);
  r rooms;
  p players;
begin
  if rate_limited('join', 300, interval '10 minutes') then
    perform fail('입장 시도가 너무 많아요. 몇 분 뒤에 다시 시도해 주세요.');
  end if;
  select * into r from rooms where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then
    -- 예외로 끝내면 위의 시도 기록까지 취소되므로, 결과로 에러를 돌려준다 (코드 무작위 대입 방지)
    return jsonb_build_object('error', '해당 코드는 존재하지 않아요.');
  end if;
  if nick is null then perform fail('닉네임을 1~12자로 입력해 주세요.'); end if;
  if p_gender is null or p_gender not in ('M', 'F') then perform fail('성별을 선택해 주세요.'); end if;

  perform cleanup(r.id);
  select * into r from rooms where id = r.id;
  if not found then perform fail('해당 코드는 존재하지 않아요.'); end if;
  if r.phase <> 'lobby' then perform fail('이미 게임이 시작된 방이에요.'); end if;
  if (select count(*) from players where room_id = r.id) >= 12 then
    perform fail('방이 꽉 찼어요. (최대 12명)');
  end if;
  if exists (select 1 from players where room_id = r.id and nickname = nick) then
    perform fail('이미 같은 닉네임이 있어요.');
  end if;

  insert into players (room_id, nickname, gender) values (r.id, nick, p_gender) returning * into p;
  perform bump(r.id);
  return jsonb_build_object('playerId', p.id, 'secret', p.secret, 'state', state(r.id, p.id));
end $$;

-- 하트비트 겸 상태 조회. 앱이 몇 초마다, 그리고 Realtime 신호를 받을 때마다 호출.
create or replace function public.tm_sync(p_player uuid, p_secret uuid) returns jsonb
language plpgsql security definer set search_path = truemask, pg_temp
as $$
declare p players;
begin
  p := enter(p_player, p_secret);
  return state(p.room_id, p.id);
end $$;

create or replace function public.tm_leave(p_player uuid, p_secret uuid) returns void
language plpgsql security definer set search_path = truemask, pg_temp
as $$
declare p players;
begin
  p := enter(p_player, p_secret);
  delete from players where id = p.id;
  perform after_removal(p.room_id);
  perform bump(p.room_id);
end $$;

create or replace function public.tm_update_settings(
  p_player uuid, p_secret uuid, p_mode text default null, p_question_count int default null
) returns jsonb
language plpgsql security definer set search_path = truemask, pg_temp
as $$
declare
  p players := enter(p_player, p_secret);
  r rooms := assert_host(p);
begin
  if r.phase <> 'lobby' then perform fail('대기실에서만 바꿀 수 있어요.'); end if;
  if p_mode is not null and p_mode not in ('mixed', 'male', 'female') then perform fail('잘못된 모드예요.'); end if;
  update rooms set
    mode = coalesce(p_mode, mode),
    question_count = case when p_question_count is null then question_count
                          else least(10, greatest(7, p_question_count)) end
  where id = r.id;
  perform bump(r.id);
  return state(r.id, p.id);
end $$;

-- 예전 구조(방 전체 공개)의 함수 정리
drop function if exists public.tm_set_lifetime_on(uuid, uuid, boolean);
drop function if exists public.tm_pick_gender(uuid, uuid, int);
drop function if exists public.tm_ad_pick(uuid, uuid, text);

-- 결제·광고 공통 확인: 혼성 게임의 최종 결과에서, 한 성별이 1명뿐인 방이 아닐 때만
create or replace function truemask.assert_can_buy(r truemask.rooms, p truemask.players) returns void
language plpgsql set search_path = truemask, pg_temp
as $$
declare st text := purchase_status(r, p);
begin
  if st = 'blocked' then perform fail('한 성별이 1명뿐이라 익명 보호를 위해 열 수 없어요.'); end if;
  if has_pass(r, p) then perform fail('이미 이번 판 전부 볼 수 있어요.'); end if;
  if st <> 'open' then perform fail('게임이 끝난 뒤 최종 결과에서 열 수 있어요.'); end if;
end $$;

-- 1회권: 산 사람 본인에게만 이번 판 모든 질문의 "남녀 섞임"을 보여준다.
-- 다른 참가자의 화면에는 아무 변화가 없다 (방 신호도 올리지 않는다).
-- TODO(출시): 인앱결제 영수증은 Edge Function 에서 검증하고 서비스 키로 game_pass 를 켜도록 교체
create or replace function public.tm_unlock_premium(p_player uuid, p_secret uuid, p_receipt text) returns jsonb
language plpgsql security definer set search_path = truemask, pg_temp
as $$
declare
  p players := enter(p_player, p_secret);
  r rooms;
begin
  select * into r from rooms where id = p.room_id;
  perform assert_can_buy(r, p);
  if not ((select value from config where key = 'allow_mock_premium') = 'true'
          and coalesce(p_receipt, '') like 'mock-receipt:%') then
    perform fail('결제를 확인하지 못했어요.');
  end if;
  if exists (select 1 from premium_receipts where receipt = p_receipt) then
    perform fail('이미 사용한 결제예요.');
  end if;
  insert into premium_receipts (receipt, room_id) values (p_receipt, r.id);
  update players set game_pass = true where id = p.id returning * into p;
  update archive_seats set game_pass = true where archive_id = r.archive_id and player_id = p.id;
  return state(r.id, p.id);
end $$;

-- 평생권(GOLD MASK): 이 참가자가 평생권을 가졌다고 등록한다. 본인에게만 혼성 게임의 "남녀 섞임"이 항상 보인다.
-- 앱은 방에 들어갈 때마다(만들기·입장·복귀) 그리고 평생권을 산 직후에 부른다. 다른 참가자는 알 수 없다.
-- TODO(출시): 영수증 대신 RevenueCat 고객 ID를 Edge Function 에서 확인하도록 교체
create or replace function public.tm_claim_lifetime(p_player uuid, p_secret uuid, p_receipt text) returns jsonb
language plpgsql security definer set search_path = truemask, pg_temp
as $$
declare
  p players := enter(p_player, p_secret);
begin
  if not ((select value from config where key = 'allow_mock_premium') = 'true' and p_receipt = 'mock-lifetime') then
    perform fail('평생권을 확인하지 못했어요.');
  end if;
  update players set lifetime = true where id = p.id;
  return state(p.room_id, p.id);
end $$;

-- 평생권(GOLD MASK)을 잠시 끈다: 가진 사람이 원할 때 이 방에서는 "남녀 섞임"을 보지 않는다.
-- 다시 켜면 앱이 tm_claim_lifetime 을 부른다. 다른 참가자는 켰는지 껐는지 알 수 없다.
create or replace function public.tm_release_lifetime(p_player uuid, p_secret uuid) returns jsonb
language plpgsql security definer set search_path = truemask, pg_temp
as $$
declare
  p players := enter(p_player, p_secret);
begin
  update players set lifetime = false where id = p.id;
  return state(p.room_id, p.id);
end $$;

-- 보상형 광고를 끝까지 본 참가자 본인에게 질문 하나의 "남녀 섞임"을 보여준다
-- (누구나, 광고 1편 = 질문 1개, 한 사람당 한 판에 1번. 나머지는 1회권 · GOLD MASK로).
-- TODO(출시): AdMob 보상형 광고의 서버 확인(SSV) 콜백을 Edge Function 으로 받아 확인하도록 교체
create or replace function public.tm_peek(p_player uuid, p_secret uuid, p_idx int, p_ad text) returns jsonb
language plpgsql security definer set search_path = truemask, pg_temp
as $$
declare
  p players := enter(p_player, p_secret);
  r rooms;
  x results;
begin
  select * into r from rooms where id = p.room_id;
  perform assert_can_buy(r, p);
  select * into x from results where room_id = r.id and idx = p_idx;
  if not found then perform fail('그런 질문은 없어요.'); end if;
  if exists (select 1 from peeks where player_id = p.id and idx = p_idx) then perform fail('이미 연 질문이에요.'); end if;
  if exists (select 1 from peeks where player_id = p.id)
     or exists (select 1 from archive_peeks where archive_id = r.archive_id and player_id = p.id) then
    perform fail('광고로는 한 판에 질문 1개만 열 수 있어요.');
  end if;
  if x.gender_hidden then perform fail('한 성별 인원이 너무 적어 익명 보호를 위해 열 수 없어요.'); end if;
  if not x.peekable then perform fail('이 질문은 열 수 없어요.'); end if;
  if not ((select value from config where key = 'allow_mock_premium') = 'true'
          and coalesce(p_ad, '') like 'mock-ad:%') then
    perform fail('광고 시청을 확인하지 못했어요.');
  end if;
  if exists (select 1 from premium_receipts where receipt = p_ad) then perform fail('이미 사용한 광고예요.'); end if;
  insert into premium_receipts (receipt, room_id) values (p_ad, r.id);
  insert into peeks (player_id, room_id, idx) values (p.id, r.id, p_idx);
  insert into archive_peeks (archive_id, player_id, idx)
    select r.archive_id, p.id, p_idx
    where exists (select 1 from archive_seats where archive_id = r.archive_id and player_id = p.id)
    on conflict do nothing;
  return state(r.id, p.id);
end $$;

-- 직전 게임(내가 마지막으로 끝까지 한 게임)의 최종 결과. 방을 나간 뒤에도 7일 동안 본인만 볼 수 있다.
-- 없으면 null. p_lifetime: GOLD MASK를 켜 둔 사람만 보낸다.
create or replace function public.tm_last_game(p_player uuid, p_secret uuid, p_lifetime text default null) returns jsonb
language plpgsql security definer set search_path = truemask, pg_temp
as $$
declare
  st archive_seats;
  a archives;
begin
  select s.* into st from archive_seats s join archives x on x.id = s.archive_id
   where s.player_id = p_player and s.secret = p_secret
   order by x.finished_at desc limit 1;
  if not found then return null; end if;
  select * into a from archives where id = st.archive_id;
  return archive_state(a, st, lifetime_ok(p_lifetime));
end $$;

-- 보관본 확인 + 결제·광고 가능 여부 (assert_can_buy 와 같은 규칙)
create or replace function truemask.archive_enter(p_player uuid, p_secret uuid, p_archive uuid, p_life boolean)
returns truemask.archive_seats
language plpgsql set search_path = truemask, pg_temp
as $$
declare
  st archive_seats;
  a archives;
  v text;
begin
  select * into st from archive_seats where archive_id = p_archive and player_id = p_player and secret = p_secret for update;
  if not found then perform fail('지난 게임 기록이 없어요. (7일이 지나면 사라져요)'); end if;
  select * into a from archives where id = p_archive;
  v := archive_purchase(a, st, p_life);
  if v = 'blocked' then perform fail('한 성별이 1명뿐이라 익명 보호를 위해 열 수 없어요.'); end if;
  if a.mode = 'mixed' and (p_life or st.game_pass) then perform fail('이미 이번 판 전부 볼 수 있어요.'); end if;
  if v <> 'open' then perform fail('이 게임은 열 수 있는 질문이 없어요.'); end if;
  return st;
end $$;

-- 직전 게임 1회권 (방을 나간 뒤에 사는 경우). 아직 그 방 최종 결과에 있으면 방에서도 바로 보인다.
revoke all on function truemask.archive_enter(uuid, uuid, uuid, boolean) from public, anon, authenticated;

create or replace function public.tm_last_unlock(
  p_player uuid, p_secret uuid, p_archive uuid, p_receipt text, p_lifetime text default null
) returns jsonb
language plpgsql security definer set search_path = truemask, pg_temp
as $$
declare
  st archive_seats := archive_enter(p_player, p_secret, p_archive, lifetime_ok(p_lifetime));
  a archives;
begin
  if not ((select value from config where key = 'allow_mock_premium') = 'true'
          and coalesce(p_receipt, '') like 'mock-receipt:%') then
    perform fail('결제를 확인하지 못했어요.');
  end if;
  if exists (select 1 from premium_receipts where receipt = p_receipt) then
    perform fail('이미 사용한 결제예요.');
  end if;
  insert into premium_receipts (receipt) values (p_receipt);
  update archive_seats set game_pass = true where archive_id = p_archive and player_id = p_player returning * into st;
  update players pl set game_pass = true from rooms r
   where pl.id = p_player and r.id = pl.room_id and r.archive_id = p_archive;
  select * into a from archives where id = p_archive;
  return archive_state(a, st, lifetime_ok(p_lifetime));
end $$;

-- 직전 게임에서 광고를 보고 질문 하나 열기 (방에서 광고로 열었든 여기서 열었든 한 판에 1개)
create or replace function public.tm_last_peek(
  p_player uuid, p_secret uuid, p_archive uuid, p_idx int, p_ad text, p_lifetime text default null
) returns jsonb
language plpgsql security definer set search_path = truemask, pg_temp
as $$
declare
  st archive_seats := archive_enter(p_player, p_secret, p_archive, lifetime_ok(p_lifetime));
  a archives;
  x archive_results;
begin
  select * into x from archive_results where archive_id = p_archive and idx = p_idx;
  if not found then perform fail('그런 질문은 없어요.'); end if;
  if exists (select 1 from archive_peeks where archive_id = p_archive and player_id = p_player and idx = p_idx) then
    perform fail('이미 연 질문이에요.');
  end if;
  if exists (select 1 from archive_peeks where archive_id = p_archive and player_id = p_player) then
    perform fail('광고로는 한 판에 질문 1개만 열 수 있어요.');
  end if;
  if x.gender_hidden then perform fail('한 성별 인원이 너무 적어 익명 보호를 위해 열 수 없어요.'); end if;
  if not x.peekable then perform fail('이 질문은 열 수 없어요.'); end if;
  if not ((select value from config where key = 'allow_mock_premium') = 'true'
          and coalesce(p_ad, '') like 'mock-ad:%') then
    perform fail('광고 시청을 확인하지 못했어요.');
  end if;
  if exists (select 1 from premium_receipts where receipt = p_ad) then perform fail('이미 사용한 광고예요.'); end if;
  insert into premium_receipts (receipt) values (p_ad);
  insert into archive_peeks (archive_id, player_id, idx) values (p_archive, p_player, p_idx);
  insert into peeks (player_id, room_id, idx)
    select pl.id, pl.room_id, p_idx from players pl join rooms r on r.id = pl.room_id
     where pl.id = p_player and r.archive_id = p_archive
    on conflict do nothing;
  select * into a from archives where id = p_archive;
  return archive_state(a, st, lifetime_ok(p_lifetime));
end $$;

create or replace function public.tm_start(p_player uuid, p_secret uuid) returns jsonb
language plpgsql security definer set search_path = truemask, pg_temp
as $$
declare
  p players := enter(p_player, p_secret);
  r rooms := assert_host(p);
  v_mode text;
  v_last text;
begin
  if r.phase <> 'lobby' then perform fail('이미 진행 중이에요.'); end if;
  if (select count(*) from players where room_id = r.id and last_seen > online_since()) < 3 then
    perform fail('익명성을 위해 최소 3명이 필요해요.');
  end if;
  -- 모드는 방장이 고르지 않는다. 시작하는 순간 방에 있는 사람들의 성별 구성으로 정한다.
  -- (대기실에서 미리 보여주면 새로 들어온 사람의 성별이 드러나므로 시작 때만 정한다)
  select case
           when bool_and(gender = 'M') then 'male'
           when bool_and(gender = 'F') then 'female'
           else 'mixed'
         end
    into v_mode
    from players where room_id = r.id;
  -- 마지막 고정 질문 (있으면 랜덤 질문 뒤에 붙인다)
  select body into v_last from questions
   where enabled and is_last and mode in (v_mode, 'common')
   order by id limit 1;
  update rooms set
    mode = v_mode,
    questions = array(
      -- 꼭 나오는 질문을 먼저 넣고 나머지를 랜덤으로 채운 뒤, 전체 순서를 다시 섞는다.
      -- 혼성 방의 나머지 자리: 섞인 방 전용 질문이 7·8개 판에 2개, 9·10개 판에 3개, 그 외는 모든 방 질문.
      -- (한쪽 질문이 모자라면 다른 쪽에서 채운다)
      select body from (
        select body from (
          select body, bool_or(is_must) as must, bool_or(mode = 'mixed') as mixed_only,
                 row_number() over (partition by bool_or(is_must), bool_or(mode = 'mixed') order by random()) as rn
          from questions
          where enabled and not is_last and mode in (v_mode, 'common')
            and body is distinct from v_last
          group by body
        ) pool
        order by must desc,
                 case when not mixed_only then 1
                      when rn <= case when r.question_count >= 9 then 3 else 2 end then 0
                      else 2 end,
                 random()
        limit r.question_count - (v_last is not null)::int
      ) picked
      order by random()
    ) || case when v_last is null then '{}'::text[] else array[v_last] end,
    question_index = 0
  where id = r.id;
  if not exists (select 1 from questions where enabled and mode in (v_mode, 'common')) then
    perform fail('지금은 남녀가 함께 있는 방에서만 할 수 있어요.');
  end if;
  delete from results where room_id = r.id;
  -- 1회권과 광고로 연 질문은 판마다 새로
  delete from peeks where room_id = r.id;
  update players set game_pass = false where room_id = r.id;
  perform begin_question(r.id);
  perform bump(r.id);
  return state(r.id, p.id);
end $$;

create or replace function public.tm_vote(p_player uuid, p_secret uuid, p_yes boolean) returns jsonb
language plpgsql security definer set search_path = truemask, pg_temp
as $$
declare
  p players := enter(p_player, p_secret);
begin
  if (select phase from rooms where id = p.room_id) <> 'voting' then perform fail('지금은 투표 시간이 아니에요.'); end if;
  if not p.is_voter then perform fail('이번 질문의 투표 대상이 아니에요.'); end if;
  if exists (select 1 from votes where player_id = p.id) then perform fail('이미 투표했어요.'); end if;
  insert into votes (player_id, room_id, yes) values (p.id, p.room_id, coalesce(p_yes, false));
  perform maybe_reveal(p.room_id);
  perform bump(p.room_id);
  return state(p.room_id, p.id);
end $$;

create or replace function public.tm_force_reveal(p_player uuid, p_secret uuid) returns jsonb
language plpgsql security definer set search_path = truemask, pg_temp
as $$
declare
  p players := enter(p_player, p_secret);
  r rooms := assert_host(p);
begin
  if r.phase <> 'voting' then perform fail('지금은 공개할 수 없어요.'); end if;
  if (select count(*) from votes where room_id = r.id) < 3 then
    perform fail('최소 3명이 투표해야 공개할 수 있어요.');
  end if;
  perform reveal(r.id);
  perform bump(r.id);
  return state(r.id, p.id);
end $$;

create or replace function public.tm_next(p_player uuid, p_secret uuid) returns jsonb
language plpgsql security definer set search_path = truemask, pg_temp
as $$
declare
  p players := enter(p_player, p_secret);
  r rooms := assert_host(p);
begin
  if r.phase <> 'reveal' then perform fail('결과 공개 후에 넘어갈 수 있어요.'); end if;
  if r.question_index + 1 >= coalesce(array_length(r.questions, 1), 0) then
    update rooms set phase = 'finished', lonely = lonely_gender(r) where id = r.id returning * into r;
    -- 게임 중에 누가 나가서 한 성별이 1명만 남았으면, 그 전 질문의 남녀 섞임도 지우고 숨긴다
    -- (보관하기 전에 지우므로 GOLD MASK를 켠 사람에게도, 직전 게임에서도 볼 수 없다)
    if r.lonely and r.mode = 'mixed' then
      update results set yes_genders = null, peekable = false, gender_hidden = not masked where room_id = r.id;
    end if;
    perform archive_game(r.id);
  else
    update rooms set question_index = question_index + 1 where id = r.id;
    perform begin_question(r.id);
  end if;
  perform bump(r.id);
  return state(r.id, p.id);
end $$;

-- "한 판 더"는 없앴다. 게임이 끝나면 각자 나가고, 결과는 보관본(tm_last_game)으로 다시 본다.
drop function if exists public.tm_restart(uuid, uuid);

-- 공개 함수만 앱(anon)에 실행 권한 부여
do $$
declare f text;
begin
  foreach f in array array[
    'tm_create_room(text,text,text,int)',
    'tm_join_room(text,text,text)',
    'tm_sync(uuid,uuid)',
    'tm_leave(uuid,uuid)',
    'tm_update_settings(uuid,uuid,text,int)',
    'tm_unlock_premium(uuid,uuid,text)',
    'tm_claim_lifetime(uuid,uuid,text)',
    'tm_release_lifetime(uuid,uuid)',
    'tm_peek(uuid,uuid,int,text)',
    'tm_start(uuid,uuid)',
    'tm_vote(uuid,uuid,boolean)',
    'tm_force_reveal(uuid,uuid)',
    'tm_next(uuid,uuid)',
    'tm_last_game(uuid,uuid,text)',
    'tm_last_unlock(uuid,uuid,uuid,text,text)',
    'tm_last_peek(uuid,uuid,uuid,int,text,text)'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;

-- PostgREST 가 새 함수를 바로 인식하도록
notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- 자동 정리: 새 방이 안 만들어져도 10분마다 지난 기록(IP·빈 방·7일 지난 결과)을 지운다.
-- 개인정보처리방침(app/public/privacy.html)에 적은 보관 기간을 지키기 위한 것. 로컬 테스트 DB처럼 pg_cron 이 없으면 건너뛴다.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('truemask-sweep', '*/10 * * * *', 'select truemask.sweep()');
  end if;
end $$;
