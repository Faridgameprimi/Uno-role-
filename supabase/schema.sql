-- ============================================================================
-- UNO ROLE (BY MRFARID) — SUPABASE POSTGRESQL SCHEMA v2
-- Jalankan seluruh SQL ini sekali di Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================
create extension if not exists pgcrypto;

-- 1. PROFILES (terhubung aman ke auth.users bcrypt)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null check (char_length(display_name) between 1 and 24),
  avatar text not null default 'role:hacker',

  level integer not null default 1 check (level >= 1),
  xp integer not null default 0 check (xp >= 0),
  elo integer not null default 100 check (elo between 100 and 4000),
  solo_elo integer not null default 100 check (solo_elo between 100 and 4000),

  matches integer not null default 0 check (matches >= 0),
  wins integer not null default 0 check (wins >= 0),
  losses integer not null default 0 check (losses >= 0),
  pvp_matches integer not null default 0 check (pvp_matches >= 0),
  pvp_wins integer not null default 0 check (pvp_wins >= 0),
  mercy_knockouts integer not null default 0 check (mercy_knockouts >= 0),
  win_streak integer not null default 0 check (win_streak >= 0),
  best_streak integer not null default 0 check (best_streak >= 0),
  skills_used integer not null default 0 check (skills_used >= 0),
  fastest_win_sec integer,
  roles_played jsonb not null default '{}'::jsonb,
  ghoust_unlocked boolean not null default false,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_elo on public.profiles (elo desc, pvp_wins desc);
create index if not exists idx_profiles_solo_elo on public.profiles (solo_elo desc, wins desc);
create index if not exists idx_profiles_level on public.profiles (level desc, xp desc);

-- Anti-cheat: cegah manipulasi elo/xp/level/wins langsung dari DevTools
create or replace function public.protect_profile_stats()
returns trigger language plpgsql as $$
begin
  if current_setting('app.allow_stat_update', true) is distinct from 'true' then
    new.level := old.level;
    new.xp := old.xp;
    new.elo := old.elo;
    new.solo_elo := old.solo_elo;
    new.matches := old.matches;
    new.wins := old.wins;
    new.losses := old.losses;
    new.pvp_matches := old.pvp_matches;
    new.pvp_wins := old.pvp_wins;
    new.mercy_knockouts := old.mercy_knockouts;
    new.win_streak := old.win_streak;
    new.best_streak := old.best_streak;
    new.skills_used := old.skills_used;
    new.fastest_win_sec := old.fastest_win_sec;
    new.roles_played := old.roles_played;
    new.ghoust_unlocked := old.ghoust_unlocked;
    new.username := old.username;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_stats on public.profiles;
create trigger trg_protect_profile_stats
  before update on public.profiles
  for each row execute function public.protect_profile_stats();

-- Auto-buat profil saat Register berhasil
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_raw text := lower(coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)));
  v_clean text := regexp_replace(v_raw, '[^a-z0-9_]', '', 'g');
  v_display text;
  v_avatar text := coalesce(new.raw_user_meta_data->>'avatar', 'role:hacker');
begin
  if char_length(v_clean) < 3 then
    v_clean := 'p_' || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;
  v_clean := left(v_clean, 20);
  if exists (select 1 from public.profiles where username = v_clean) then
    v_clean := left(v_clean, 15) || '_' || substr(replace(new.id::text, '-', ''), 1, 4);
  end if;
  v_display := left(trim(coalesce(new.raw_user_meta_data->>'display_name', v_clean)), 24);
  if v_display = '' then v_display := v_clean; end if;
  insert into public.profiles (id, username, display_name, avatar)
  values (new.id, v_clean, v_display, v_avatar)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. MATCH HISTORY
create table if not exists public.match_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  mode text not null default 'uno_role',
  match_type text not null default 'solo' check (match_type in ('solo', 'pvp_casual', 'pvp_ranked')),
  difficulty text not null default 'normal',
  role_id text,
  room_code text,
  placement integer not null default 1,
  player_count integer not null default 4,
  won boolean not null default false,
  knocked_out boolean not null default false,
  cards_left integer not null default 0,
  duration_sec integer not null default 0,
  skills_used integer not null default 0,
  elo_delta integer not null default 0,
  xp_gained integer not null default 0,
  reason text,
  created_at timestamptz not null default now()
);
create index if not exists idx_match_history_user on public.match_history (user_id, created_at desc);

-- 3. ROOMS & ROOM PLAYERS
create table if not exists public.rooms (
  code text primary key check (code ~ '^[A-Z0-9]{4,8}$'),
  host_client_id text not null,
  host_user_id uuid references auth.users(id) on delete set null,
  host_name text not null,
  mode text not null default 'uno_role' check (mode in ('uno_role', 'no_mercy')),
  is_ranked boolean not null default false,
  is_public boolean not null default true,
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'finished', 'cancelled')),
  max_players integer not null default 4 check (max_players between 2 and 4),
  fill_bots boolean not null default true,
  player_count integer not null default 1 check (player_count between 0 and 4),
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_rooms_public_waiting on public.rooms (is_public, status, updated_at desc);

create table if not exists public.room_players (
  room_code text not null references public.rooms(code) on delete cascade,
  client_id text not null,
  user_id uuid references auth.users(id) on delete set null,
  display_name text not null,
  avatar text not null default 'role:hacker',
  level integer not null default 1,
  elo integer not null default 1000,
  role_id text default 'hacker',
  is_ready boolean not null default false,
  is_host boolean not null default false,
  seat_index integer not null default 0,
  joined_at timestamptz not null default now(),
  primary key (room_code, client_id)
);

create or replace function public.sync_room_player_count()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_code text := coalesce(new.room_code, old.room_code);
  v_cnt integer;
begin
  select count(*) into v_cnt from public.room_players where room_code = v_code;
  update public.rooms set player_count = v_cnt, updated_at = now() where code = v_code;
  return null;
end;
$$;

drop trigger if exists trg_sync_room_player_count on public.room_players;
create trigger trg_sync_room_player_count
  after insert or delete on public.room_players
  for each row execute function public.sync_room_player_count();

-- 4. RLS POLICIES
alter table public.profiles enable row level security;
alter table public.match_history enable row level security;
alter table public.rooms enable row level security;
alter table public.room_players enable row level security;

drop policy if exists "profiles_read_all" on public.profiles;
create policy "profiles_read_all" on public.profiles for select using (true);

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "history_read_own" on public.match_history;
create policy "history_read_own" on public.match_history for select using (auth.uid() = user_id);

drop policy if exists "rooms_select_all" on public.rooms;
create policy "rooms_select_all" on public.rooms for select using (true);

drop policy if exists "rooms_insert_policy" on public.rooms;
create policy "rooms_insert_policy" on public.rooms
  for insert with check ((is_ranked = false) or (auth.uid() is not null and host_user_id = auth.uid()));

drop policy if exists "rooms_update_policy" on public.rooms;
create policy "rooms_update_policy" on public.rooms
  for update using ((host_user_id is null) or (auth.uid() = host_user_id));

drop policy if exists "rooms_delete_policy" on public.rooms;
create policy "rooms_delete_policy" on public.rooms
  for delete using ((host_user_id is null) or (auth.uid() = host_user_id));

drop policy if exists "room_players_select_all" on public.room_players;
create policy "room_players_select_all" on public.room_players for select using (true);

drop policy if exists "room_players_insert_all" on public.room_players;
create policy "room_players_insert_all" on public.room_players for insert with check (true);

drop policy if exists "room_players_update_all" on public.room_players;
create policy "room_players_update_all" on public.room_players
  for update using ((user_id is null) or (auth.uid() = user_id));

drop policy if exists "room_players_delete_all" on public.room_players;
create policy "room_players_delete_all" on public.room_players
  for delete using ((user_id is null) or (auth.uid() = user_id));

-- 5. SECURE RPC FUNCTIONS
create or replace function public.resolve_login_email(p_identifier text)
returns text language plpgsql security definer set search_path = public, auth as $$
declare
  v_id text := lower(trim(coalesce(p_identifier, '')));
  v_email text;
begin
  if v_id = '' then return null; end if;
  if position('@' in v_id) > 0 then return v_id; end if;
  select u.email into v_email
  from public.profiles p join auth.users u on u.id = p.id
  where p.username = v_id limit 1;
  return v_email;
end;
$$;
grant execute on function public.resolve_login_email(text) to anon, authenticated;

create or replace function public.is_username_available(p_username text)
returns boolean language sql security definer set search_path = public as $$
  select not exists (select 1 from public.profiles where username = lower(trim(p_username)));
$$;
grant execute on function public.is_username_available(text) to anon, authenticated;

create or replace function public.xp_for_next_level(p_level integer)
returns integer language sql immutable as $$
  select 150 + greatest(0, p_level - 1) * 60;
$$;

create or replace function public.record_match_result(
  p_mode text default 'uno_role',
  p_match_type text default 'solo',
  p_difficulty text default 'normal',
  p_role_id text default null,
  p_room_code text default null,
  p_placement integer default 1,
  p_player_count integer default 4,
  p_won boolean default false,
  p_knocked_out boolean default false,
  p_cards_left integer default 0,
  p_duration_sec integer default 0,
  p_skills_used integer default 0,
  p_opponent_elos integer[] default array[]::integer[],
  p_reason text default ''
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_prof public.profiles%rowtype;
  v_elo_delta integer := 0;
  v_xp_gain integer := 0;
  v_k numeric;
  v_sum numeric := 0;
  v_opp integer;
  v_exp numeric;
  v_score numeric;
  v_n integer := greatest(2, coalesce(p_player_count, 2));
  v_mult numeric := 1.0;
  v_diff_rating integer := 975;
  v_old_level integer;
  v_new_level integer;
  v_new_xp integer;
  v_new_elo integer;
  v_new_solo_elo integer;
  v_new_streak integer;
  v_new_best integer;
  v_new_fastest integer;
  v_roles jsonb;
  v_skills integer := least(greatest(0, coalesce(p_skills_used, 0)), 30);
begin
  if v_uid is null then raise exception 'Harus login untuk menyimpan hasil'; end if;
  select * into v_prof from public.profiles where id = v_uid for update;
  if not found then raise exception 'Profil tidak ditemukan'; end if;

  v_old_level := v_prof.level;
  v_new_level := v_prof.level;
  v_new_xp := v_prof.xp;
  v_new_elo := v_prof.elo;
  v_new_solo_elo := v_prof.solo_elo;
  v_new_streak := case when p_won then v_prof.win_streak + 1 else 0 end;
  v_new_best := greatest(v_prof.best_streak, v_new_streak);

  if p_match_type = 'pvp_ranked' then
    v_k := case when v_prof.pvp_matches < 20 then 32 else 24 end;
    if array_length(p_opponent_elos, 1) is not null and array_length(p_opponent_elos, 1) > 0 then
      foreach v_opp in array p_opponent_elos loop
        v_opp := greatest(100, least(3500, coalesce(v_opp, 1000)));
        v_exp := 1.0 / (1.0 + power(10.0, (v_opp - v_prof.elo)::numeric / 400.0));
        v_score := case
          when p_won then 1.0
          when p_placement = 2 and v_n >= 3 then 0.55
          when p_placement = 3 and v_n >= 4 then 0.25
          else 0.0
        end;
        v_sum := v_sum + (v_score - v_exp);
      end loop;
      v_elo_delta := round((v_k / greatest(1, array_length(p_opponent_elos, 1))) * v_sum);
    else
      v_elo_delta := case when p_won then 20 else -16 end;
    end if;
    if p_knocked_out then v_elo_delta := v_elo_delta - 4; end if;
    v_elo_delta := greatest(-40, least(45, v_elo_delta));
    v_new_elo := least(4000, greatest(100, v_prof.elo + v_elo_delta));
  elsif p_match_type = 'solo' then
    v_diff_rating := case lower(coalesce(p_difficulty, 'normal'))
      when 'easy' then 800 when 'normal' then 975 when 'hard' then 1150
      when 'super_hard' then 1350 when 'impossible' then 1600 else 975
    end;
    v_exp := 1.0 / (1.0 + power(10.0, (v_diff_rating - v_prof.solo_elo)::numeric / 400.0));
    v_elo_delta := round(24.0 * ((case when p_won then 1.0 else 0.0 end) - v_exp));
    if p_knocked_out then v_elo_delta := v_elo_delta - 4; end if;
    v_elo_delta := greatest(-32, least(36, v_elo_delta));
    v_new_solo_elo := least(4000, greatest(100, v_prof.solo_elo + v_elo_delta));
  end if;

  v_mult := case
    when p_match_type = 'pvp_ranked' then 1.3
    when p_match_type = 'pvp_casual' then 1.15
    else case lower(coalesce(p_difficulty, 'normal'))
      when 'easy' then 0.7 when 'normal' then 1.0 when 'hard' then 1.25
      when 'super_hard' then 1.5 when 'impossible' then 1.85 else 1.0
    end
  end;

  v_xp_gain := case when p_match_type = 'solo' then 35 else 55 end;
  if p_won then
    v_xp_gain := v_xp_gain + case when p_match_type = 'pvp_ranked' then 130 when p_match_type = 'pvp_casual' then 100 else 80 end;
    v_xp_gain := v_xp_gain + least(v_new_streak * 12, 60);
  elsif p_placement = 2 and v_n >= 3 then
    v_xp_gain := v_xp_gain + 35;
  end if;
  v_xp_gain := round((v_xp_gain + least(v_skills * 6, 36)) * v_mult);
  if p_knocked_out then v_xp_gain := v_xp_gain - 10; end if;
  v_xp_gain := greatest(20, least(600, v_xp_gain));

  v_new_xp := v_new_xp + v_xp_gain;
  while v_new_xp >= public.xp_for_next_level(v_new_level) loop
    v_new_xp := v_new_xp - public.xp_for_next_level(v_new_level);
    v_new_level := v_new_level + 1;
  end loop;

  v_roles := coalesce(v_prof.roles_played, '{}'::jsonb);
  if p_role_id is not null and p_role_id <> '' then
    v_roles := jsonb_set(v_roles, array[p_role_id], to_jsonb(coalesce((v_roles->>p_role_id)::integer, 0) + 1));
  end if;

  v_new_fastest := v_prof.fastest_win_sec;
  if p_won and p_duration_sec > 0 and (v_new_fastest is null or p_duration_sec < v_new_fastest) then
    v_new_fastest := p_duration_sec;
  end if;

  perform set_config('app.allow_stat_update', 'true', true);
  update public.profiles set
    level = v_new_level, xp = v_new_xp, elo = v_new_elo, solo_elo = v_new_solo_elo,
    matches = matches + 1,
    wins = wins + (case when p_won then 1 else 0 end),
    losses = losses + (case when p_won then 0 else 1 end),
    pvp_matches = pvp_matches + (case when p_match_type like 'pvp_%' then 1 else 0 end),
    pvp_wins = pvp_wins + (case when p_match_type like 'pvp_%' and p_won then 1 else 0 end),
    mercy_knockouts = mercy_knockouts + (case when p_knocked_out then 1 else 0 end),
    win_streak = v_new_streak, best_streak = v_new_best, skills_used = skills_used + v_skills,
    fastest_win_sec = v_new_fastest, roles_played = v_roles,
    ghoust_unlocked = ghoust_unlocked or p_won, updated_at = now()
  where id = v_uid returning * into v_prof;

  insert into public.match_history (
    user_id, mode, match_type, difficulty, role_id, room_code,
    placement, player_count, won, knocked_out, cards_left,
    duration_sec, skills_used, elo_delta, xp_gained, reason
  ) values (
    v_uid, p_mode, p_match_type, p_difficulty, p_role_id, p_room_code,
    greatest(1, least(4, coalesce(p_placement, 1))), v_n, p_won, p_knocked_out,
    greatest(0, coalesce(p_cards_left, 0)), greatest(0, coalesce(p_duration_sec, 0)),
    v_skills, v_elo_delta, v_xp_gain, left(coalesce(p_reason, ''), 200)
  );

  return jsonb_build_object(
    'profile', to_jsonb(v_prof),
    'elo_delta', v_elo_delta,
    'xp_gained', v_xp_gain,
    'old_level', v_old_level,
    'new_level', v_new_level,
    'leveled_up', v_new_level > v_old_level
  );
end;
$$;
grant execute on function public.record_match_result(
  text, text, text, text, text, integer, integer, boolean, boolean, integer, integer, integer, integer[], text
) to authenticated;

create or replace function public.cleanup_stale_rooms()
returns void language sql security definer set search_path = public as $$
  delete from public.rooms where updated_at < now() - interval '3 hours';
$$;
grant execute on function public.cleanup_stale_rooms() to anon, authenticated;

do $$ begin alter publication supabase_realtime add table public.rooms; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.room_players; exception when duplicate_object then null; end $$;


-- 6. MULTI-SESSION PROTECTION & PROFILE AVATARS
-- One authenticated account can occupy only one room/match at a time.
create unique index if not exists uq_room_players_one_room_per_account
  on public.room_players(user_id) where user_id is not null;

-- Keep rating in the supported 100-4000 range for both queues.
alter table public.profiles drop constraint if exists profiles_elo_range;
alter table public.profiles add constraint profiles_elo_range check (elo between 100 and 4000);
alter table public.profiles drop constraint if exists profiles_solo_elo_range;
alter table public.profiles add constraint profiles_solo_elo_range check (solo_elo between 100 and 4000);

-- Create the public 'avatars' storage bucket in Supabase Storage if it does not exist.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 3145728, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 3145728,
  allowed_mime_types = array['image/png','image/jpeg','image/webp'];

drop policy if exists "avatar_read_public" on storage.objects;
create policy "avatar_read_public" on storage.objects for select using (bucket_id = 'avatars');
drop policy if exists "avatar_insert_own_folder" on storage.objects;
create policy "avatar_insert_own_folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "avatar_update_own_folder" on storage.objects;
create policy "avatar_update_own_folder" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);


drop policy if exists "history_read_public_profiles" on public.match_history;
create policy "history_read_public_profiles" on public.match_history for select using (true);


create or replace function public.lock_room_role_during_match()
returns trigger language plpgsql as $$
declare v_status text;
begin
  if new.role_id is distinct from old.role_id then
    select status into v_status from public.rooms where code = old.room_code;
    if v_status = 'playing' then
      raise exception 'Role tidak boleh diganti setelah match dimulai.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_lock_room_role_during_match on public.room_players;
create trigger trg_lock_room_role_during_match
  before update on public.room_players
  for each row execute function public.lock_room_role_during_match();


-- Kode game menulis status 'cancelled' saat host putus; perbarui constraint database lama.
alter table public.rooms drop constraint if exists rooms_status_check;
alter table public.rooms add constraint rooms_status_check check (status in ('waiting','playing','finished','cancelled'));
