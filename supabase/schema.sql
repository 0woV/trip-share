-- 여행 일정 공유 앱 - Supabase 스키마
-- Supabase 대시보드 > SQL Editor 에 전체를 붙여넣고 Run 을 한 번 누르세요.
-- 여러 번 실행해도 안전합니다 (기존 데이터는 지워지지 않습니다).

create schema if not exists private;
grant usage on schema private to authenticated;

-- ───────────── 테이블 ─────────────
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null check (char_length(title) between 1 and 60),
  start_date date not null,
  end_date date not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (end_date >= start_date and end_date - start_date < 60)
);

create table if not exists public.members (
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 20),
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create index if not exists members_user_idx on public.members(user_id);

create table if not exists public.places (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  day int not null check (day between 1 and 60),
  position int not null default 0,
  name text not null check (char_length(name) between 1 and 120),
  address text not null default '' check (char_length(address) <= 400),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  google_place_id text,
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
-- 장소 종류 (예: '🍽️ 식당'). 이미 만든 테이블에도 칸을 추가합니다.
alter table public.places add column if not exists kind text not null default ''
  check (char_length(kind) <= 40);
create index if not exists places_room_idx on public.places(room_id, day, position);

create table if not exists public.memos (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  pinned boolean not null default false,
  author text not null default '' check (char_length(author) <= 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists memos_room_idx on public.memos(room_id);

create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  created_at timestamptz not null default now(),
  unique (id, room_id)
);
create index if not exists folders_room_idx on public.folders(room_id);

create table if not exists public.files (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  folder_id uuid,
  name text not null check (char_length(name) between 1 and 200),
  path text not null unique,
  mime text not null default '',
  size bigint not null default 0,
  uploader text not null default '' check (char_length(uploader) <= 20),
  created_at timestamptz not null default now(),
  -- 다른 방의 폴더에 넣을 수 없게 하고, 폴더를 지우면 파일은 '미분류'로 남깁니다.
  foreign key (folder_id, room_id) references public.folders(id, room_id)
    on delete set null (folder_id),
  check (path like room_id::text || '/%')
);
create index if not exists files_room_idx on public.files(room_id);

-- ───────────── 권한 확인 함수 ─────────────
create or replace function private.is_member(p_room uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.room_id = p_room and m.user_id = (select auth.uid())
  );
$$;

-- 파일 경로는 "방ID/파일ID.확장자" 형식입니다.
create or replace function private.can_access_file(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.room_id::text = split_part(p_name, '/', 1)
      and m.user_id = (select auth.uid())
  );
$$;

revoke all on function private.is_member(uuid) from public;
revoke all on function private.can_access_file(text) from public;
grant execute on function private.is_member(uuid) to authenticated;
grant execute on function private.can_access_file(text) to authenticated;

-- ───────────── 멤버 내보내기 (방장만) ─────────────
create or replace function private.new_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- 헷갈리는 I,O,0,1 제외
  v_bytes bytea;
  v_code text;
begin
  loop
    v_bytes := uuid_send(gen_random_uuid());
    v_code := '';
    for i in 0..9 loop
      continue when i in (6, 8); -- UUID 고정 비트가 있는 바이트는 제외
      v_code := v_code || substr(alphabet, (get_byte(v_bytes, i) & 31) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.rooms r where r.code = v_code);
  end loop;
  return v_code;
end $$;
revoke all on function private.new_code() from public;

-- 예전 코드로 다시 들어오지 못하게 초대코드도 새로 만듭니다.
create or replace function public.kick_member(p_room uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.rooms r where r.id = p_room and r.created_by = auth.uid()) then
    raise exception 'not_owner';
  end if;
  if p_user = auth.uid() then raise exception 'cannot_kick_self'; end if;
  delete from public.members m where m.room_id = p_room and m.user_id = p_user;
  if found then
    update public.rooms r set code = private.new_code() where r.id = p_room;
  end if;
end $$;

-- 가입 없이 만든 방을 로그인한 계정으로 옮길 때 방장도 함께 넘깁니다.
create or replace function public.transfer_room(p_room uuid, p_to uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.members m where m.room_id = p_room and m.user_id = p_to) then
    raise exception 'not_member';
  end if;
  update public.rooms r set created_by = p_to where r.id = p_room and r.created_by = auth.uid();
  if not found then raise exception 'not_owner'; end if;
end $$;

revoke all on function public.kick_member(uuid, uuid) from public, anon;
revoke all on function public.transfer_room(uuid, uuid) from public, anon;
grant execute on function public.kick_member(uuid, uuid) to authenticated;
grant execute on function public.transfer_room(uuid, uuid) to authenticated;

-- ───────────── 방 만들기 / 참여하기 ─────────────
create or replace function public.create_room(
  p_title text, p_start date, p_end date, p_nickname text)
returns public.rooms language plpgsql security definer set search_path = '' as $$
declare
  v_code text := private.new_code();
  v_room public.rooms;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  insert into public.rooms (code, title, start_date, end_date, created_by)
    values (v_code, trim(p_title), p_start, p_end, auth.uid())
    returning * into v_room;
  insert into public.members (room_id, user_id, nickname)
    values (v_room.id, auth.uid(), trim(p_nickname));
  return v_room;
end $$;

create or replace function public.join_room(p_code text, p_nickname text)
returns public.rooms language plpgsql security definer set search_path = '' as $$
declare v_room public.rooms;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into v_room from public.rooms r
    where r.code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g'));
  if v_room.id is null then raise exception 'room_not_found'; end if;
  insert into public.members (room_id, user_id, nickname)
    values (v_room.id, auth.uid(), trim(p_nickname))
    on conflict (room_id, user_id) do update set nickname = excluded.nickname;
  return v_room;
end $$;

-- 하루 안의 순서를 한 번에 저장
create or replace function public.reorder_places(p_room uuid, p_day int, p_ids uuid[])
returns void language sql security invoker set search_path = '' as $$
  update public.places p set position = t.ord::int
  from unnest(p_ids) with ordinality as t(id, ord)
  where p.id = t.id and p.room_id = p_room and p.day = p_day;
$$;

revoke all on function public.create_room(text, date, date, text) from public, anon;
revoke all on function public.join_room(text, text) from public, anon;
revoke all on function public.reorder_places(uuid, int, uuid[]) from public, anon;
grant execute on function public.create_room(text, date, date, text) to authenticated;
grant execute on function public.join_room(text, text) to authenticated;
grant execute on function public.reorder_places(uuid, int, uuid[]) to authenticated;

-- ───────────── RLS: 방 멤버만 읽고 쓸 수 있음 ─────────────
alter table public.rooms enable row level security;
alter table public.members enable row level security;
alter table public.places enable row level security;
alter table public.memos enable row level security;
alter table public.folders enable row level security;
alter table public.files enable row level security;

revoke all on public.rooms, public.members, public.places,
  public.memos, public.folders, public.files from anon, authenticated;
grant select, delete on public.rooms to authenticated;
grant update (title, start_date, end_date) on public.rooms to authenticated;
grant select, delete on public.members to authenticated;
grant select, insert, update, delete
  on public.places, public.memos, public.folders, public.files to authenticated;

drop policy if exists "members read room" on public.rooms;
create policy "members read room" on public.rooms for select to authenticated
  using (private.is_member(id));
drop policy if exists "members edit room" on public.rooms;
create policy "members edit room" on public.rooms for update to authenticated
  using (private.is_member(id)) with check (private.is_member(id));
drop policy if exists "owner deletes room" on public.rooms;
create policy "owner deletes room" on public.rooms for delete to authenticated
  using (created_by = (select auth.uid()));

drop policy if exists "members read members" on public.members;
create policy "members read members" on public.members for select to authenticated
  using (private.is_member(room_id));
drop policy if exists "leave room" on public.members;
create policy "leave room" on public.members for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "members manage places" on public.places;
create policy "members manage places" on public.places for all to authenticated
  using (private.is_member(room_id)) with check (private.is_member(room_id));
drop policy if exists "members manage memos" on public.memos;
create policy "members manage memos" on public.memos for all to authenticated
  using (private.is_member(room_id)) with check (private.is_member(room_id));
drop policy if exists "members manage folders" on public.folders;
create policy "members manage folders" on public.folders for all to authenticated
  using (private.is_member(room_id)) with check (private.is_member(room_id));
drop policy if exists "members manage files" on public.files;
create policy "members manage files" on public.files for all to authenticated
  using (private.is_member(room_id)) with check (private.is_member(room_id));

-- ───────────── 파일 보관함 (비공개 버킷, 파일당 20MB) ─────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trip-files', 'trip-files', false, 20971520,
  array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "trip files read" on storage.objects;
create policy "trip files read" on storage.objects for select to authenticated
  using (bucket_id = 'trip-files' and private.can_access_file(name));
drop policy if exists "trip files upload" on storage.objects;
create policy "trip files upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'trip-files' and private.can_access_file(name));
drop policy if exists "trip files delete" on storage.objects;
create policy "trip files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'trip-files' and private.can_access_file(name));
