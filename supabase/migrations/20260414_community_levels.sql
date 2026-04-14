-- Community Hosting Phase 1 — Initial schema
-- Apply via Supabase dashboard → SQL Editor → New query → paste → Run.

-- Community levels: published levels with metadata
create table public.community_levels (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  author_display_name text not null,
  name text not null,
  level_json jsonb not null,
  thumbnail_data_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  play_count integer not null default 0,
  hidden boolean not null default false,
  hidden_reason text
);

create index community_levels_created_at_idx on public.community_levels (created_at desc);
create index community_levels_play_count_idx on public.community_levels (play_count desc);
create index community_levels_author_idx on public.community_levels (author_id);

-- Reports: per-level flagging
create table public.community_reports (
  id uuid primary key default gen_random_uuid(),
  level_id uuid not null references public.community_levels(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text,
  created_at timestamptz not null default now(),
  unique (level_id, reporter_id)
);

create index community_reports_level_idx on public.community_reports (level_id);

-- Auto-hide a level once it has 3+ reports
create or replace function check_report_threshold() returns trigger language plpgsql as $$
begin
  update public.community_levels
  set hidden = true,
      hidden_reason = 'auto_hidden_3_reports'
  where id = new.level_id
    and (select count(*) from public.community_reports where level_id = new.level_id) >= 3;
  return new;
end;
$$;

create trigger community_reports_threshold
  after insert on public.community_reports
  for each row execute function check_report_threshold();

-- RLS: anyone can read non-hidden levels (or hidden ones owned by themselves)
alter table public.community_levels enable row level security;

create policy "Anyone can read visible community levels"
  on public.community_levels for select
  using (hidden = false or auth.uid() = author_id);

create policy "Users can publish their own levels (max 2)"
  on public.community_levels for insert
  with check (
    auth.uid() = author_id
    and (select count(*) from public.community_levels where author_id = auth.uid()) < 2
  );

create policy "Users can update their own levels"
  on public.community_levels for update
  using (auth.uid() = author_id)
  with check (auth.uid() = author_id);

create policy "Users can delete their own levels"
  on public.community_levels for delete
  using (auth.uid() = author_id);

-- Reports: insert-only by signed-in users; readable only by the reporter
alter table public.community_reports enable row level security;

create policy "Signed-in users can report"
  on public.community_reports for insert
  with check (auth.uid() = reporter_id);

create policy "Users can read their own reports"
  on public.community_reports for select
  using (auth.uid() = reporter_id);

-- Public RPC for incrementing play count (callable without auth)
create or replace function increment_play_count(level_id uuid)
returns void language plpgsql security definer as $$
begin
  update public.community_levels
  set play_count = play_count + 1
  where id = level_id and hidden = false;
end;
$$;

grant execute on function increment_play_count to anon, authenticated;
