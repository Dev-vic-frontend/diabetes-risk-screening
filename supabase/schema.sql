-- Diabetes Risk Screening: database schema for user accounts and saved checks.
-- Run once in the Supabase SQL editor (Dashboard -> SQL Editor -> New query -> paste -> Run).
-- Safe to re-run: it drops and recreates only the objects defined here.

-- ---------------------------------------------------------------------------
-- Saved checks: one row per result a signed-in user chooses to save.
-- Only measurements and the score are stored; no names, emails or free text.
-- ---------------------------------------------------------------------------
drop table if exists public.checks cascade;

create table public.checks (
  id             bigint generated always as identity primary key,
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at     timestamptz not null default now(),
  sex            text not null check (sex in ('female', 'male')),
  glucose_mgdl   real not null check (glucose_mgdl between 40 and 400),
  bmi            real not null check (bmi between 10 and 70),
  age            smallint not null check (age between 18 and 100),
  pregnancies    smallint check (pregnancies between 0 and 20),
  pedigree       real check (pedigree between 0 and 2.5),
  blood_pressure real check (blood_pressure between 30 and 200),
  skin_thickness real check (skin_thickness between 1 and 100),
  insulin        real check (insulin between 1 and 900),
  score          real not null check (score between 0 and 1),
  model_version  text not null default 'v1' check (char_length(model_version) <= 20)
);

create index checks_user_created_idx on public.checks (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Row-level security: every signed-in user can see, add and delete ONLY their
-- own rows. Anonymous visitors can do nothing. There is no update policy, so
-- saved results cannot be edited after the fact.
-- ---------------------------------------------------------------------------
alter table public.checks enable row level security;
alter table public.checks force row level security;

revoke all on public.checks from anon;
grant select, insert, delete on public.checks to authenticated;

create policy "Users read their own checks"
  on public.checks for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users save their own checks"
  on public.checks for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users delete their own checks"
  on public.checks for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- Abuse limit: at most 500 saved checks per account.
-- ---------------------------------------------------------------------------
create or replace function public.enforce_check_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.checks where user_id = new.user_id) >= 500 then
    raise exception 'History limit reached (500 saved checks). Delete some to save more.';
  end if;
  return new;
end;
$$;

create trigger checks_limit
  before insert on public.checks
  for each row execute function public.enforce_check_limit();

revoke all on function public.enforce_check_limit() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- "Delete my account": removes the caller's login and, through the cascade,
-- every saved check. Callable only by a signed-in user, only for themselves.
-- ---------------------------------------------------------------------------
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;
  delete from public.checks where user_id = uid;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
