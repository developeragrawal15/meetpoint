-- Run this in Supabase → SQL Editor

create table if not exists rooms (
  id               uuid        default gen_random_uuid() primary key,
  code             text        unique not null,
  destination_name text        not null,
  destination_lat  float8      not null,
  destination_lng  float8      not null,
  created_at       timestamptz default now()
);

create table if not exists members (
  id        uuid        default gen_random_uuid() primary key,
  room_id   uuid        references rooms(id) on delete cascade not null,
  name      text        not null,
  lat       float8,
  lng       float8,
  color     text        not null,
  status    text        not null default 'waiting',  -- waiting | located | heading | arrived
  joined_at timestamptz default now()
);

-- Enable Row Level Security (permissive for this demo — tighten for production)
alter table rooms   enable row level security;
alter table members enable row level security;

create policy "rooms_all"   on rooms   for all using (true) with check (true);
create policy "members_all" on members for all using (true) with check (true);

-- Enable Realtime
alter publication supabase_realtime add table rooms;
alter publication supabase_realtime add table members;
