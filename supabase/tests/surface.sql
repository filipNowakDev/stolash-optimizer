-- The whole exposed surface, as lists (docs/PRD-cloud.md section 6a), and a direct attack on
-- each lock. Run by run.sh after access.sql, in the same database, reusing its t.* helpers.
-- A migration that adds a table, a function or a right fails here until the list below is
-- changed on purpose, so what the API exposes is always decided, never left over.
\set ON_ERROR_STOP on

begin;

-- ------------------------------------------------------------------ the lists
do $$
declare
  found text;
begin
  -- Every table has row level security, and there are no views to go round it.
  select string_agg(n.nspname || '.' || c.relname, ', ') into found
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private') and c.relkind in ('r', 'p') and not c.relrowsecurity;
  perform t.ok(found is null, 'row level security is off on: ' || coalesce(found, ''));

  select string_agg(n.nspname || '.' || c.relname, ', ') into found
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private') and c.relkind in ('v', 'm', 'f');
  perform t.ok(found is null, 'views (they run as their owner, past the policies) exist: ' || coalesce(found, ''));

  -- Every table in public has a policy that grants something, and a second that restricts.
  select string_agg(c.relname, ', ') into found
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
    and not exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polpermissive);
  perform t.ok(found is null, 'no permissive policy on: ' || coalesce(found, ''));
  select string_agg(c.relname, ', ') into found
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
    and not exists (select 1 from pg_policy p where p.polrelid = c.oid and not p.polpermissive);
  perform t.ok(found is null, 'no restrictive policy (the second lock) on: ' || coalesce(found, ''));

  -- A guest holds nothing on any table, column or sequence.
  select string_agg(distinct table_schema || '.' || table_name, ', ') into found
  from information_schema.role_table_grants
  where grantee = 'anon' and table_schema in ('public', 'private');
  perform t.ok(found is null, 'anon holds rights on: ' || coalesce(found, ''));
  select string_agg(distinct table_name || '.' || column_name, ', ') into found
  from information_schema.column_privileges
  where grantee = 'anon' and table_schema in ('public', 'private');
  perform t.ok(found is null, 'anon holds column rights on: ' || coalesce(found, ''));
  select string_agg(distinct c.relname, ', ') into found
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private') and c.relkind = 'S'
    and (has_sequence_privilege('anon', c.oid, 'USAGE') or has_sequence_privilege('authenticated', c.oid, 'USAGE'));
  perform t.ok(found is null, 'a sequence is open to the API roles: ' || coalesce(found, ''));

  -- A signed-in user reads these tables and has no other table-level right: no insert,
  -- update, delete, truncate, references or trigger.
  select string_agg(distinct table_name || ':' || privilege_type, ', ') into found
  from information_schema.role_table_grants
  where grantee = 'authenticated' and table_schema in ('public', 'private')
    and not (privilege_type = 'SELECT' and table_name in
      ('documents', 'profiles', 'shares', 'workshop_members', 'workshop_preferences', 'workshops'));
  perform t.ok(found is null, 'authenticated holds table rights beyond reading six tables: ' || coalesce(found, ''));
  select string_agg(distinct table_name, ',' order by table_name) into found
  from information_schema.role_table_grants
  where grantee = 'authenticated' and table_schema in ('public', 'private') and privilege_type = 'SELECT';
  perform t.ok(found = 'documents,profiles,shares,workshop_members,workshop_preferences,workshops',
    'authenticated reads: ' || coalesce(found, ''));

  -- The only columns a signed-in user can write.
  select string_agg(x, ' ' order by x) into found from (
    select table_name || '.' || privilege_type || '(' || string_agg(column_name, ',' order by column_name) || ')' as x
    from information_schema.column_privileges
    where grantee = 'authenticated' and table_schema in ('public', 'private')
      and privilege_type in ('INSERT', 'UPDATE')
    group by table_name, privilege_type) w;
  perform t.ok(found =
    'documents.INSERT(data,id,kind,name,schema_version,workshop_id) '
    || 'documents.UPDATE(data,deleted_at,name,schema_version) '
    || 'profiles.UPDATE(locale) '
    || 'workshop_preferences.UPDATE(column_map,defaults,settings)',
    'authenticated can write: ' || coalesce(found, ''));

  -- The functions the API roles can run, from any schema of ours. PUBLIC counts.
  select string_agg(n.nspname || '.' || p.proname, ', ' order by n.nspname || '.' || p.proname) into found
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prokind = 'f' and has_function_privilege('anon', p.oid, 'EXECUTE');
  perform t.ok(found = 'public.get_shared_composition', 'anon can run: ' || coalesce(found, ''));
  select string_agg(n.nspname || '.' || p.proname, ', ' order by n.nspname || '.' || p.proname) into found
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prokind = 'f' and has_function_privilege('authenticated', p.oid, 'EXECUTE');
  perform t.ok(found =
    'private.my_workshops, public.am_i_admin, public.create_share, public.get_shared_composition, '
    || 'public.list_accounts, public.revoke_share, public.set_account_status',
    'authenticated can run: ' || coalesce(found, ''));

  -- Functions that run as their owner cannot be hijacked through the search path.
  select string_agg(n.nspname || '.' || p.proname, ', ') into found
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prosecdef
    and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c = 'search_path=""');
  perform t.ok(found is null, 'search path not pinned on: ' || coalesce(found, ''));

  -- No policy trusts a claim the user can edit.
  select string_agg(polname, ', ') into found from pg_policy
  where coalesce(pg_get_expr(polqual, polrelid), '') || coalesce(pg_get_expr(polwithcheck, polrelid), '') ilike '%meta%data%';
  perform t.ok(found is null, 'a policy reads user metadata: ' || coalesce(found, ''));
end $$;

-- ---------------------------------------- closed by default: what a migration makes next
do $$
begin
  create table public.zz_probe (id int);
  create function public.zz_probe_fn() returns int language sql as 'select 1';
  create function private.zz_probe_fn() returns int language sql as 'select 1';
  create table private.zz_probe (id int);

  perform t.ok(not has_table_privilege('anon', 'public.zz_probe', 'select'), 'a new table is open to anon');
  perform t.ok(not has_table_privilege('authenticated', 'public.zz_probe', 'select'), 'a new table is open to signed-in users');
  perform t.ok(not has_function_privilege('anon', 'public.zz_probe_fn()', 'execute'), 'a new function is open to anon');
  perform t.ok(not has_function_privilege('authenticated', 'public.zz_probe_fn()', 'execute'), 'a new function is open to signed-in users');
  perform t.ok(not has_function_privilege('anon', 'private.zz_probe_fn()', 'execute'), 'a new private function is open to anon');
  perform t.ok(not has_function_privilege('authenticated', 'private.zz_probe_fn()', 'execute'), 'a new private function is open to signed-in users');
  perform t.ok(not has_table_privilege('authenticated', 'private.zz_probe', 'select'), 'a new private table is open');

  drop table public.zz_probe; drop table private.zz_probe;
  drop function public.zz_probe_fn(); drop function private.zz_probe_fn();
end $$;

-- ---------------------------------------------------------------------- the locks
do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000000a';
  b uuid := '00000000-0000-0000-0000-00000000000b';
  wa uuid := '00000000-0000-0000-0000-0000000000a1';
  wb uuid := '00000000-0000-0000-0000-0000000000b1';
  ca uuid := '33333333-3333-3333-3333-33333333333a';
  tbl text;
  open_on text;
begin
  -- Two approved accounts, each with a workshop, a composition, a link and preferences.
  update public.profiles set status = 'approved' where id in (a, b);
  insert into public.workshops (id, name, owner_id) values (wa, 'a', a), (wb, 'b', b);
  insert into public.workshop_members values (wa, a, 'owner'), (wb, b, 'owner');
  insert into public.workshop_preferences (workshop_id) values (wa), (wb);
  insert into public.documents (workshop_id, id, kind, name, schema_version, data)
    values (wa, ca, 'composition', 'A''s', 1, '{}');
  insert into public.shares (workshop_id, document_id, created_by) values (wa, ca, a);

  -- The trigger functions and the admin check cannot be called by hand by anyone: the error
  -- is a refusal of the right, not Postgres's "can only be called as a trigger".
  foreach tbl in array array['private.handle_new_user()', 'private.limit_documents()',
    'private.stamp_document()', 'private.stamp_preferences()', 'private.is_platform_admin()'] loop
    perform t.as_user(b);
    perform t.denied_with('select ' || tbl, 'permission denied', 'a signed-in user runs ' || tbl);
    perform t.as_anon();
    perform t.denied_with('select ' || tbl, 'permission denied', 'a guest runs ' || tbl);
    perform t.as_super();
  end loop;

  -- ...and yet they work: a new account still gets its profile when the sign-in service,
  -- which holds no right to the function, adds the account.
  create role fake_auth_admin nologin;
  grant usage on schema auth to fake_auth_admin;
  grant insert on auth.users to fake_auth_admin;
  set local role fake_auth_admin;
  insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ee', 'e@example.com');
  reset role;
  perform t.ok((select status from public.profiles where id = '00000000-0000-0000-0000-0000000000ee') = 'pending',
    'a new account no longer gets its pending profile');

  -- The closed list of tables is closed to a guest in every way, and to a signed-in user
  -- in every way but reading and the columns above.
  foreach tbl in array array['documents', 'profiles', 'shares', 'workshop_members', 'workshop_preferences', 'workshops'] loop
    perform t.as_anon();
    perform t.denied('select 1 from public.' || tbl, 'a guest reads ' || tbl);
    perform t.denied('delete from public.' || tbl, 'a guest deletes from ' || tbl);
    perform t.denied('truncate public.' || tbl, 'a guest truncates ' || tbl);
    perform t.as_user(b);
    perform t.denied('delete from public.' || tbl, 'a signed-in user deletes from ' || tbl);
    perform t.denied('truncate public.' || tbl, 'a signed-in user truncates ' || tbl);
    perform t.as_super();
  end loop;
  perform t.as_user(b);
  perform t.denied('select 1 from private.platform_admins', 'a signed-in user reads the admin list');
  perform t.denied('select 1 from private.platform_admins where false', 'a signed-in user reads the admin list, filtered');
  perform t.as_super();

  -- The second lock. A permissive policy that opens a table to everyone is added by mistake
  -- (as a superuser would), and another workshop's account still sees none of A's rows.
  foreach tbl in array array['documents', 'profiles', 'shares', 'workshop_members', 'workshop_preferences', 'workshops'] loop
    execute format('create policy zz_open on public.%I for all to authenticated using (true) with check (true)', tbl);
    perform t.as_user(b);
    open_on := case tbl
      when 'profiles' then 'id = ' || quote_literal(a)
      when 'workshops' then 'id = ' || quote_literal(wa)
      when 'workshop_members' then 'workshop_id = ' || quote_literal(wa)
      else 'workshop_id = ' || quote_literal(wa) end;
    perform t.ok(t.count(format('select 1 from public.%I where %s', tbl, open_on)) = 0,
      'a mistaken open policy on ' || tbl || ' shows another workshop''s rows');
    perform t.as_super();
    execute format('drop policy zz_open on public.%I', tbl);
  end loop;

  -- ...and the same mistake cannot be written through either: B cannot move or add rows into A's.
  create policy zz_open on public.documents for all to authenticated using (true) with check (true);
  perform t.as_user(b);
  perform t.denied(format(
    'insert into public.documents (workshop_id, id, kind, name, schema_version, data)
     values (%L, gen_random_uuid(), ''box'', ''x'', 1, ''{}'')', wa),
    'a mistaken open policy lets a stranger write into another workshop');
  perform t.ok(t.changed(format('update public.documents set name = ''x'' where id = %L', ca)) = 0,
    'a mistaken open policy lets a stranger change another workshop''s document');
  perform t.as_super();
  drop policy zz_open on public.documents;
end $$;

rollback;

\echo all surface tests passed
