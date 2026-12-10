-- Diabetes Risk Screening: password recovery with security questions.
-- Each user picks 3 of 10 questions (the question text lives in the website; only the
-- question number is stored here). Answers are stored only as bcrypt hashes.
-- Run after schema.sql. Safe to re-run.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- tables
create table if not exists public.security_answers (
  user_id     uuid     not null references auth.users (id) on delete cascade,
  question_id smallint not null check (question_id between 1 and 10),
  answer_hash text     not null,
  created_at  timestamptz not null default now(),
  primary key (user_id, question_id)
);

create table if not exists public.recovery_attempts (
  id           bigint generated always as identity primary key,
  email        text not null,
  attempted_at timestamptz not null default now(),
  success      boolean not null
);
create index if not exists recovery_attempts_email_time on public.recovery_attempts (email, attempted_at desc);

-- Nobody reads or writes these tables directly; only the functions below touch them.
alter table public.security_answers  enable row level security;
alter table public.security_answers  force row level security;
alter table public.recovery_attempts enable row level security;
alter table public.recovery_attempts force row level security;
revoke all on public.security_answers  from anon, authenticated;
revoke all on public.recovery_attempts from anon, authenticated;

-- Answers are compared case-insensitively, ignoring extra spaces.
create or replace function public.normalize_answer(a text)
returns text language sql immutable set search_path = ''
as $$ select regexp_replace(lower(trim(coalesce(a, ''))), '\s+', ' ', 'g') $$;
revoke execute on function public.normalize_answer(text) from public, anon, authenticated;

-- ---------------------------------------------------------------- signed-in user
-- Does the signed-in user have security questions set up?
create or replace function public.has_security_answers()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.security_answers where user_id = auth.uid()) $$;
revoke execute on function public.has_security_answers() from public, anon;
grant  execute on function public.has_security_answers() to authenticated;

-- Save (or replace) the signed-in user's 3 questions and answers.
-- answers: [{"q": 1, "a": "..."}, {"q": 4, "a": "..."}, {"q": 7, "a": "..."}]
create or replace function public.set_security_answers(answers jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  item jsonb;
  qs smallint[] := '{}';
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if jsonb_typeof(answers) <> 'array' or jsonb_array_length(answers) <> 3 then
    raise exception 'Choose exactly 3 questions';
  end if;
  for item in select * from jsonb_array_elements(answers) loop
    if (item->>'q')::int not between 1 and 10 then raise exception 'Unknown question'; end if;
    if (item->>'q')::smallint = any (qs) then raise exception 'Choose 3 different questions'; end if;
    if length(public.normalize_answer(item->>'a')) < 2 then raise exception 'Each answer needs at least 2 characters'; end if;
    if length(item->>'a') > 100 then raise exception 'Answers must be 100 characters or fewer'; end if;
    qs := qs || (item->>'q')::smallint;
  end loop;

  delete from public.security_answers where user_id = uid;
  insert into public.security_answers (user_id, question_id, answer_hash)
  select uid, (e->>'q')::smallint,
         extensions.crypt(public.normalize_answer(e->>'a'), extensions.gen_salt('bf', 8))
  from jsonb_array_elements(answers) e;
end;
$$;
revoke execute on function public.set_security_answers(jsonb) from public, anon;
grant  execute on function public.set_security_answers(jsonb) to authenticated;

-- ---------------------------------------------------------------- signed-out recovery
-- Which 3 questions to ask for this email. For an unknown email it returns a made-up but
-- stable set, so the page never reveals whether an account exists.
create or replace function public.get_security_questions(p_email text)
returns smallint[] language plpgsql stable security definer set search_path = ''
as $$
declare
  e text := lower(trim(p_email));
  qs smallint[];
begin
  select array_agg(sa.question_id order by md5(e || sa.question_id::text)) into qs
  from public.security_answers sa
  join auth.users u on u.id = sa.user_id
  where lower(u.email) = e and u.email_confirmed_at is not null;

  if qs is null or array_length(qs, 1) <> 3 then
    select array_agg(q order by md5(e || q::text)) into qs
    from (select q::smallint from generate_series(1, 10) q order by md5('decoy' || e || q::text) limit 3) d;
  end if;
  return qs;
end;
$$;
revoke execute on function public.get_security_questions(text) from public;
grant  execute on function public.get_security_questions(text) to anon, authenticated;

-- Check the answers and, if all 3 are right, set a new password.
-- Returns 'ok', 'wrong', 'locked' (5 wrong tries in the last hour) or 'weak_password'.
create or replace function public.reset_password_with_answers(p_email text, p_answers jsonb, p_new_password text)
returns text language plpgsql volatile security definer set search_path = ''
as $$
declare
  e text := lower(trim(p_email));
  uid uuid;
  right_count int := 0;
begin
  if (select count(*) from public.recovery_attempts
      where email = e and not success and attempted_at > now() - interval '1 hour') >= 5 then
    return 'locked';
  end if;

  if p_new_password is null or length(p_new_password) < 8 or length(p_new_password) > 72
     or p_new_password !~ '[A-Za-z]' or p_new_password !~ '[0-9]' then
    return 'weak_password';
  end if;

  select id into uid from auth.users where lower(email) = e and email_confirmed_at is not null;

  if uid is not null and jsonb_typeof(p_answers) = 'array' and jsonb_array_length(p_answers) = 3 then
    -- Count the user's stored questions that were answered correctly (repeating one
    -- question in the request cannot count more than once).
    select count(*) into right_count
    from public.security_answers sa
    where sa.user_id = uid
      and exists (
        select 1 from jsonb_array_elements(p_answers) x
        where (x->>'q') ~ '^[0-9]{1,2}$'
          and (x->>'q')::smallint = sa.question_id
          and sa.answer_hash = extensions.crypt(public.normalize_answer(x->>'a'), sa.answer_hash));
  else
    perform extensions.crypt('x', extensions.gen_salt('bf', 8));  -- similar timing for unknown emails
  end if;

  if uid is null or right_count < 3
     or (select count(*) from public.security_answers where user_id = uid) <> 3 then
    insert into public.recovery_attempts (email, success) values (e, false);
    return 'wrong';
  end if;

  update auth.users
     set encrypted_password = extensions.crypt(p_new_password, extensions.gen_salt('bf', 10)),
         updated_at = now()
   where id = uid;
  delete from auth.sessions where user_id = uid;  -- sign out everywhere else
  insert into public.recovery_attempts (email, success) values (e, true);
  return 'ok';
end;
$$;
revoke execute on function public.reset_password_with_answers(text, jsonb, text) from public;
grant  execute on function public.reset_password_with_answers(text, jsonb, text) to anon, authenticated;
