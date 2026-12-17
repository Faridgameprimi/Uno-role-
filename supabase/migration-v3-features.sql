-- UNO Role optional feature migration v3
-- Run in Supabase SQL Editor. Passwords are NEVER exposed by these tables.
create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  receiver_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check(status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  unique(sender_id, receiver_id),
  check(sender_id <> receiver_id)
);
alter table public.friend_requests enable row level security;
drop policy if exists "friend_requests_read_participants" on public.friend_requests;
create policy "friend_requests_read_participants" on public.friend_requests
 for select using (auth.uid() in (sender_id,receiver_id));
drop policy if exists "friend_requests_send_self" on public.friend_requests;
create policy "friend_requests_send_self" on public.friend_requests
 for insert with check (auth.uid()=sender_id and status='pending');
drop policy if exists "friend_requests_update_receiver" on public.friend_requests;
create policy "friend_requests_update_receiver" on public.friend_requests
 for update using (auth.uid()=receiver_id) with check (auth.uid()=receiver_id);

create table if not exists public.player_presence (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_seen timestamptz not null default now(),
  status text not null default 'online' check(status in ('online','away','offline'))
);
alter table public.player_presence enable row level security;
drop policy if exists "presence_read_authenticated" on public.player_presence;
create policy "presence_read_authenticated" on public.player_presence
 for select to authenticated using (true);
drop policy if exists "presence_write_self" on public.player_presence;
create policy "presence_write_self" on public.player_presence
 for insert to authenticated with check(auth.uid()=user_id);
drop policy if exists "presence_update_self" on public.player_presence;
create policy "presence_update_self" on public.player_presence
 for update to authenticated using(auth.uid()=user_id) with check(auth.uid()=user_id);

create table if not exists public.role_elo (
  user_id uuid not null references auth.users(id) on delete cascade,
  role_id text not null,
  elo integer not null default 1000 check(elo between 100 and 4000),
  ranked_matches integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key(user_id,role_id)
);
alter table public.role_elo enable row level security;
drop policy if exists "role_elo_read_all" on public.role_elo;
create policy "role_elo_read_all" on public.role_elo for select using(true);
-- Only a trusted server-side function/service role may update role Elo.
drop policy if exists "role_elo_no_client_writes" on public.role_elo;
create policy "role_elo_no_client_writes" on public.role_elo for all
 using(false) with check(false);

create table if not exists public.game_mode_settings (
  mode text primary key check(mode in ('ranked','classic')),
  starting_cards integer not null default 7 check(starting_cards between 3 and 20),
  turn_seconds integer not null default 20 check(turn_seconds between 5 and 120),
  updated_at timestamptz not null default now()
);
alter table public.game_mode_settings enable row level security;
drop policy if exists "mode_settings_public_read" on public.game_mode_settings;
create policy "mode_settings_public_read" on public.game_mode_settings for select using(true);
-- Admin changes must be performed by a trusted server endpoint checking
-- auth.jwt()->'app_metadata'->>'role' = 'admin'; never expose service_role keys.
insert into public.game_mode_settings(mode,starting_cards,turn_seconds) values ('ranked',7,20),('classic',7,30)
on conflict(mode) do nothing;

-- v3.1: friend list helpers, custom role catalogue, per-role Ranked Elo.
-- Safe to run repeatedly.
create index if not exists idx_friend_requests_receiver_status on public.friend_requests(receiver_id,status,created_at desc);
create index if not exists idx_presence_last_seen on public.player_presence(last_seen desc);

drop policy if exists "friend_requests_read_participants" on public.friend_requests;
drop policy if exists "friend_requests_send_self" on public.friend_requests;
drop policy if exists "friend_requests_update_receiver" on public.friend_requests;
create policy "friend_requests_read_participants" on public.friend_requests for select to authenticated using (auth.uid() in (sender_id,receiver_id));
create policy "friend_requests_send_self" on public.friend_requests for insert to authenticated with check (auth.uid()=sender_id and status='pending');
create policy "friend_requests_update_receiver" on public.friend_requests for update to authenticated using (auth.uid()=receiver_id and status='pending') with check (auth.uid()=receiver_id and status in ('accepted','declined'));

drop policy if exists "presence_read_authenticated" on public.player_presence;
drop policy if exists "presence_write_self" on public.player_presence;
drop policy if exists "presence_update_self" on public.player_presence;
create policy "presence_read_authenticated" on public.player_presence for select to authenticated using (true);
create policy "presence_write_self" on public.player_presence for insert to authenticated with check (auth.uid()=user_id);
create policy "presence_update_self" on public.player_presence for update to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);

create table if not exists public.role_catalog (
  id text primary key check (id ~ '^[a-z0-9_-]{3,32}$'),
  name text not null,
  short text not null default '',
  description text not null,
  effect text not null default 'none' check (effect in ('draw_one','skip_next','reverse','shield_once','none')),
  image_url text,
  is_custom boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.role_catalog enable row level security;
drop policy if exists "role_catalog_read_all" on public.role_catalog;
create policy "role_catalog_read_all" on public.role_catalog for select using (true);
-- Writes only through the Edge Function using service_role after app_metadata.role=admin.

drop policy if exists "role_elo_read_all" on public.role_elo;
create policy "role_elo_read_all" on public.role_elo for select to authenticated using (true);
drop policy if exists "role_elo_no_client_writes" on public.role_elo;
create policy "role_elo_no_client_writes" on public.role_elo for all to authenticated using (false) with check (false);

-- Elo for a role is updated only when a ranked PvP result is inserted by the
-- existing SECURITY DEFINER result RPC. Casual and bot games do not qualify.
create or replace function public.apply_role_elo_from_ranked_result()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.match_type = 'pvp_ranked' and new.role_id is not null and new.role_id <> '' then
    insert into public.role_elo(user_id,role_id,elo,ranked_matches,updated_at)
    values(new.user_id,new.role_id,greatest(100,least(4000,1000+coalesce(new.elo_delta,0))),1,now())
    on conflict(user_id,role_id) do update set
      elo=greatest(100,least(4000,public.role_elo.elo+coalesce(new.elo_delta,0))),
      ranked_matches=public.role_elo.ranked_matches+1,
      updated_at=now();
  end if;
  return new;
end;
$$;
drop trigger if exists trg_role_elo_ranked_result on public.match_history;
create trigger trg_role_elo_ranked_result after insert on public.match_history
for each row execute function public.apply_role_elo_from_ranked_result();

-- Keep online status meaningful even if a browser tab is closed unexpectedly.
create or replace function public.get_player_presence(p_user_id uuid)
returns text language sql stable security invoker set search_path=public as $$
  select case when last_seen > now() - interval '90 seconds' and status='online' then 'online'
              when last_seen > now() - interval '5 minutes' then 'away' else 'offline' end
  from public.player_presence where user_id=p_user_id;
$$;
grant execute on function public.get_player_presence(uuid) to authenticated;

-- Ensure both game mode rows exist. Clients can read; only admin Edge Function writes.
insert into public.game_mode_settings(mode,starting_cards,turn_seconds)
values ('ranked',7,20),('classic',7,30)
on conflict(mode) do nothing;


-- Public image bucket for custom role artwork. Uploads are performed by the admin Edge Function.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('role-assets','role-assets',true,2097152,array['image/png','image/jpeg','image/webp'])
on conflict(id) do update set public=true,file_size_limit=2097152,allowed_mime_types=array['image/png','image/jpeg','image/webp'];
drop policy if exists "role_assets_public_read" on storage.objects;
create policy "role_assets_public_read" on storage.objects for select using (bucket_id='role-assets');
grant select on public.role_catalog to anon, authenticated;
grant select on public.role_elo to authenticated;
grant select, insert, update on public.player_presence to authenticated;
grant select, insert, update on public.friend_requests to authenticated;
grant select on public.game_mode_settings to anon, authenticated;

-- Enforce the admin-configured card count and turn timer at the database boundary.
create or replace function public.enforce_room_mode_settings()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_cfg public.game_mode_settings%rowtype; v_mode text;
begin
  v_mode := case when new.is_ranked then 'ranked' else 'classic' end;
  select * into v_cfg from public.game_mode_settings where mode=v_mode;
  if found then
    new.settings := coalesce(new.settings,'{}'::jsonb) || jsonb_build_object(
      'startCards',v_cfg.starting_cards,
      'turnSeconds',v_cfg.turn_seconds
    );
  end if;
  return new;
end;
$$;
drop trigger if exists trg_enforce_room_mode_settings on public.rooms;
create trigger trg_enforce_room_mode_settings before insert or update of is_ranked,settings on public.rooms
for each row execute function public.enforce_room_mode_settings();


-- Allow a sender to retry a previously declined request without creating duplicate rows.
drop policy if exists "friend_requests_resend_declined" on public.friend_requests;
create policy "friend_requests_resend_declined" on public.friend_requests
  for update to authenticated
  using (auth.uid() = sender_id and status = 'declined')
  with check (auth.uid() = sender_id and status = 'pending');
