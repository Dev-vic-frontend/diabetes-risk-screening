-- Security test for the checks table. Run in the Supabase SQL editor AFTER schema.sql.
-- It creates two throwaway test users, acts as each one, checks what they can and
-- cannot do, deletes the test users again, and shows a PASS/FAIL table.

create temp table if not exists rls_results (test text, result text);
truncate rls_results;
grant insert on rls_results to authenticated, anon;

do $$
declare
  a uuid := '00000000-0000-4000-8000-00000000000a';
  b uuid := '00000000-0000-4000-8000-00000000000b';
  n int;
begin
  insert into auth.users (id, email, aud, role)
  values (a, 'rls-test-a@example.invalid', 'authenticated', 'authenticated'),
         (b, 'rls-test-b@example.invalid', 'authenticated', 'authenticated');

  -- act as user A
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.checks (sex, glucose_mgdl, bmi, age, score) values ('female', 120, 28, 35, 0.24);
  select count(*) into n from public.checks;
  insert into rls_results values ('A can save and read own check', case when n = 1 then 'PASS' else 'FAIL (' || n || ')' end);

  begin
    insert into public.checks (user_id, sex, glucose_mgdl, bmi, age, score) values (b, 'female', 120, 28, 35, 0.24);
    insert into rls_results values ('A cannot save a check as B', 'FAIL (insert allowed)');
  exception when others then
    insert into rls_results values ('A cannot save a check as B', 'PASS');
  end;

  begin
    update public.checks set score = 0.01;
    get diagnostics n = row_count;
    insert into rls_results values ('A cannot edit saved checks', case when n = 0 then 'PASS' else 'FAIL (' || n || ' edited)' end);
  exception when others then
    insert into rls_results values ('A cannot edit saved checks', 'PASS');
  end;

  -- act as user B
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.checks;
  insert into rls_results values ('B cannot see A''s checks', case when n = 0 then 'PASS' else 'FAIL (' || n || ' visible)' end);
  delete from public.checks;
  get diagnostics n = row_count;
  insert into rls_results values ('B cannot delete A''s checks', case when n = 0 then 'PASS' else 'FAIL (' || n || ' deleted)' end);

  -- act as an anonymous visitor
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  begin
    select count(*) into n from public.checks;
    insert into rls_results values ('Anonymous visitors cannot read checks', case when n = 0 then 'PASS' else 'FAIL (' || n || ' visible)' end);
  exception when others then
    insert into rls_results values ('Anonymous visitors cannot read checks', 'PASS');
  end;

  -- back to the admin role: confirm A's row survived B's delete, then clean up
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.checks where user_id = a;
  insert into rls_results values ('A''s check still exists after B tried to delete it', case when n = 1 then 'PASS' else 'FAIL' end);
  delete from auth.users where id in (a, b);
  select count(*) into n from public.checks where user_id in (a, b);
  insert into rls_results values ('Deleting a user deletes their checks', case when n = 0 then 'PASS' else 'FAIL' end);
end;
$$;

select * from rls_results;
