-- Access tests for supabase/migrations (docs/PRD-cloud.md section 11).
-- Run with run.sh. Any failed check raises and stops the script.
\set ON_ERROR_STOP on

create schema t;
grant usage on schema t to anon, authenticated;

create function t.ok(cond boolean, what text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAILED: %', what; end if;
end $$;

-- The statement must raise.
create function t.denied(sql text, what text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    return;
  end;
  raise exception 'FAILED (allowed): %', what;
end $$;

-- The statement must raise, with a message containing `fragment`.
create function t.denied_with(sql text, fragment text, what text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    if position(fragment in sqlerrm) = 0 then
      raise exception 'FAILED (wrong reason, got "%"): %', sqlerrm, what;
    end if;
    return;
  end;
  raise exception 'FAILED (allowed): %', what;
end $$;

create function t.count(sql text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute 'select count(*) from (' || sql || ') q' into n;
  return n;
end $$;

-- Rows changed by a statement.
create function t.changed(sql text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute sql;
  get diagnostics n = row_count;
  return n;
end $$;

create function t.as_user(uid uuid, aal text default 'aal1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'aal', aal)::text, true);
  set local role authenticated;
end $$;

create function t.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{}', true);
  set local role anon;
end $$;

create function t.as_super() returns void language plpgsql as $$
begin
  reset role;
end $$;

grant execute on all functions in schema t to anon, authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.com'),
  ('00000000-0000-0000-0000-0000000000dd', 'admin@example.com');
insert into private.platform_admins values ('00000000-0000-0000-0000-0000000000dd');

begin;
do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000000a';
  b uuid := '00000000-0000-0000-0000-00000000000b';
  c uuid := '00000000-0000-0000-0000-00000000000c';
  d uuid := '00000000-0000-0000-0000-0000000000dd';
  wa uuid; wb uuid;
  doc uuid := '11111111-1111-1111-1111-111111111111';
  comp uuid := '22222222-2222-2222-2222-222222222222';
  tok text;
  old text;
  shid uuid;
begin
  -- A trigger made a pending profile for every account.
  perform t.ok((select count(*) from public.profiles where status = 'pending') = 4,
    'new accounts are pending');

  -- Approval: only an admin with a second factor.
  perform t.as_user(c);
  perform t.denied(format('select public.set_account_status(%L, ''approved'')', c),
    'a pending user approves itself with the function');
  perform t.denied(format('update public.profiles set status = ''approved'' where id = %L', c),
    'a pending user approves itself with an update');
  perform t.denied('select * from public.list_accounts()', 'a user lists accounts');
  perform t.ok(public.am_i_admin() is false, 'a pending user is no admin');
  perform t.as_user(d, 'aal1');
  perform t.ok(public.am_i_admin() is true, 'an admin knows it is one');
  perform t.denied(format('select public.set_account_status(%L, ''approved'')', a),
    'an admin without a second factor approves');
  perform t.as_anon();
  perform t.denied('select public.am_i_admin()', 'a guest asks about admins');
  perform t.denied(format('select public.set_account_status(%L, ''approved'')', a),
    'a guest approves');
  perform t.as_super();

  perform t.as_user(d, 'aal2');
  perform t.ok(t.count('select * from public.list_accounts()') = 4, 'an admin lists accounts');
  perform public.set_account_status(a, 'approved');
  perform public.set_account_status(b, 'approved');
  perform t.as_super();

  select workshop_id into wa from public.workshop_members where user_id = a;
  select workshop_id into wb from public.workshop_members where user_id = b;
  perform t.ok(wa is not null and wb is not null and wa <> wb, 'each approved user has a workshop');
  perform t.ok((select role from public.workshop_members where user_id = a) = 'owner', 'owner role');
  perform t.ok(t.count('select 1 from public.workshop_preferences') = 2, 'preferences rows made');

  -- Approving twice makes no second workshop.
  perform t.as_user(d, 'aal2');
  perform public.set_account_status(a, 'approved');
  perform t.as_super();
  perform t.ok(t.count('select 1 from public.workshops') = 2, 'approving again adds nothing');

  -- An approved member writes and reads its own documents.
  perform t.as_user(a);
  perform t.ok(t.changed(format(
    'insert into public.documents (workshop_id, id, kind, name, schema_version, data)
     values (%L, %L, ''box'', ''Shelf'', 1, ''{"x":1}'')', wa, doc)) = 1, 'insert');
  perform t.ok((select revision from public.documents where id = doc) = 1, 'revision starts at 1');
  perform t.ok(t.changed(format(
    'update public.documents set data = ''{"x":2}'' where id = %L', doc)) = 1, 'update');
  perform t.ok((select revision from public.documents where id = doc) = 2, 'revision counts up');
  perform t.ok((select updated_by from public.documents where id = doc) = a, 'updated_by is set');
  perform t.denied(format('update public.documents set revision = 99 where id = %L', doc),
    'the client sets the revision');
  perform t.denied(format('update public.documents set workshop_id = %L where id = %L', wb, doc),
    'a document moves to another workshop');
  perform t.denied(format('update public.documents set kind = ''job'' where id = %L', doc),
    'a document changes kind');
  perform t.denied(format('delete from public.documents where id = %L', doc), 'a hard delete');
  perform t.ok(t.changed(format(
    'update public.documents set deleted_at = now() where id = %L', doc)) = 1, 'soft delete');
  perform t.ok((select revision from public.documents where id = doc) = 3, 'delete is a revision');
  perform t.denied(format(
    'insert into public.documents (workshop_id, id, kind, name, schema_version, data)
     values (%L, gen_random_uuid(), ''box'', ''Mine'', 1, ''{}'')', wb),
    'a member writes into another workshop');
  perform t.denied(format('update public.workshops set plan = ''pro'' where id = %L', wa),
    'a user writes the plan');
  perform t.denied(format('insert into public.workshop_members values (%L, %L, ''member'')', wb, a),
    'a user adds itself to a workshop');
  perform t.ok(t.count('select 1 from public.workshops') = 1, 'a user sees only its workshop');
  perform t.ok(t.count('select 1 from public.profiles') = 1, 'a user sees only its profile');
  perform t.as_super();

  -- Others' rows are invisible and cannot be changed.
  perform t.as_user(b);
  perform t.ok(t.count('select 1 from public.documents') = 0, 'B reads A''s documents');
  perform t.ok(t.changed(format(
    'update public.documents set name = ''stolen'' where id = %L', doc)) = 0, 'B changes A''s document');
  perform t.ok(t.changed(format(
    'update public.workshop_preferences set settings = ''{}'' where workshop_id = %L', wa)) = 0,
    'B changes A''s preferences');
  perform t.ok(t.changed(format(
    'update public.workshop_preferences set settings = ''{"k":1}'' where workshop_id = %L', wb)) = 1,
    'B changes its own preferences');
  perform t.ok((select revision from public.workshop_preferences where workshop_id = wb) = 2,
    'preferences revision counts up');
  perform t.as_super();

  -- A pending account has no access, and an admin sees accounts, not projects.
  perform t.as_user(c);
  perform t.ok(t.count('select 1 from public.documents') = 0, 'pending reads documents');
  perform t.denied(format(
    'insert into public.documents (workshop_id, id, kind, name, schema_version, data)
     values (%L, gen_random_uuid(), ''box'', ''x'', 1, ''{}'')', wa),
    'pending writes documents');
  perform t.as_user(d, 'aal2');
  perform t.ok(t.count('select 1 from public.documents') = 0, 'an admin reads documents');
  perform t.as_super();

  -- Guests have nothing.
  perform t.as_anon();
  perform t.denied('select * from public.documents', 'a guest reads documents');
  perform t.denied('select * from public.profiles', 'a guest reads profiles');
  perform t.denied('select * from private.platform_admins', 'a guest reads the admin list');
  perform t.as_super();

  -- Read-only links: one to a composition, stopped by a function, and turned on again
  -- with a new token.
  perform t.as_user(a);
  perform t.ok(t.changed(format(
    'insert into public.documents (workshop_id, id, kind, name, schema_version, data)
     values (%L, %L, ''composition'', ''Kitchen'', 1, ''{"boxes":[]}'')', wa, comp)) = 1,
    'a composition to share');
  tok := public.create_share(wa, comp);
  perform t.ok(length(tok) = 64, 'a link has a long token');
  perform t.ok(t.count(format('select 1 from public.shares where token = %L', tok)) = 1,
    'a member reads its links');
  select s.id into shid from public.shares s where s.token = tok;
  perform t.denied(format('select public.create_share(%L, %L)', wa, doc), 'a link to a box');
  perform t.denied(format('select public.create_share(%L, %L, now() - interval ''1 day'')', wa, comp),
    'a link that expired before it began');
  perform t.denied(format('select public.create_share(%L, %L, now() + interval ''2 years'')', wa, comp),
    'a link that lasts years');
  perform t.denied(format('select public.create_share(%L, %L)', wa, comp),
    'a second link to a composition whose link works');
  perform t.ok((select s.token from public.shares s where s.id = shid) = tok,
    'and the refused attempt changed nothing');
  perform t.denied(format('update public.shares set token = ''x'' where token = %L', tok),
    'a token is rewritten');
  perform t.denied(format('update public.shares set expires_at = null where token = %L', tok),
    'an expiry is rewritten');
  perform t.denied(format('update public.shares set document_id = %L where token = %L', doc, tok),
    'a link is pointed elsewhere');
  perform t.denied(format('update public.shares set revoked_at = now() where token = %L', tok),
    'a link is stopped without the function');
  perform t.denied(format(
    'insert into public.shares (workshop_id, document_id, created_by) values (%L, %L, %L)', wa, comp, a),
    'a link is made without the function');
  perform t.denied(format('delete from public.shares where token = %L', tok), 'a link is deleted');

  perform t.as_user(b);
  perform t.denied(format('select public.create_share(%L, %L)', wa, comp),
    'a member of another workshop links to this composition');
  perform t.denied(format('select public.create_share(%L, %L)', wb, comp),
    'a link to a document that is not in the workshop named');
  perform t.ok(t.count('select 1 from public.shares') = 0, 'B reads A''s links');
  perform t.denied(format('select public.revoke_share(%L)', shid), 'B stops A''s link');
  perform t.as_user(c);
  perform t.denied(format('select public.create_share(%L, %L)', wa, comp), 'a pending account makes a link');
  perform t.denied(format('select public.revoke_share(%L)', shid), 'a pending account stops a link');
  perform t.ok(t.count('select 1 from public.shares') = 0, 'a pending account reads links');

  perform t.as_anon();
  perform t.denied('select * from public.shares', 'a guest reads the links');
  perform t.denied(format('select public.create_share(%L, %L)', wa, comp), 'a guest makes a link');
  perform t.denied(format('select public.revoke_share(%L)', shid), 'a guest stops a link');
  perform t.ok(t.count(format('select * from public.get_shared_composition(%L)', tok)) = 1,
    'a guest opens a link');
  perform t.ok((select name from public.get_shared_composition(tok)) = 'Kitchen', 'it is the composition');
  perform t.ok(t.count(format('select * from public.get_shared_composition(%L)', tok || 'x')) = 0,
    'a wrong token');
  perform t.ok(t.count('select * from public.get_shared_composition('''')') = 0, 'an empty token');
  perform t.ok(t.count('select * from public.get_shared_composition(null)') = 0, 'no token');

  -- A missing workshop is refused as not allowed, before anything else is looked at.
  perform t.as_user(a);
  perform t.denied_with('select public.create_share(null, null)', 'not allowed', 'no workshop named');
  perform t.denied_with(format('select public.create_share(null, %L)', comp), 'not allowed',
    'a composition but no workshop named');

  -- Switching off.
  perform t.as_user(a);
  perform public.revoke_share(shid);
  perform t.as_anon();
  perform t.ok(t.count(format('select * from public.get_shared_composition(%L)', tok)) = 0,
    'a stopped link shows nothing');
  perform t.as_user(a);
  perform t.denied(format('select public.revoke_share(%L)', shid), 'a stopped link is stopped again');
  perform t.denied(format('update public.shares set revoked_at = null where id = %L', shid),
    'a stopped link is resumed');

  -- Switching on again makes a new token, and the old one stays dead.
  old := tok;
  tok := public.create_share(wa, comp, now() + interval '1 day');
  perform t.ok(tok <> old and length(tok) = 64, 'sharing again makes a new token');
  perform t.ok(t.count(format('select 1 from public.shares where document_id = %L', comp)) = 1,
    'there is still one link to the composition');
  perform t.ok((select s.id from public.shares s where s.token = tok) = shid, 'it is the same link');
  perform t.as_anon();
  perform t.ok(t.count(format('select * from public.get_shared_composition(%L)', old)) = 0,
    'the old token stays dead');
  perform t.ok(t.count(format('select * from public.get_shared_composition(%L)', tok)) = 1,
    'and the new one works');

  -- An expired link: nothing shows, and sharing can begin again.
  perform t.as_super();
  update public.shares set expires_at = now() - interval '1 minute' where token = tok;
  perform t.as_anon();
  perform t.ok(t.count(format('select * from public.get_shared_composition(%L)', tok)) = 0,
    'an expired link shows nothing');
  perform t.as_user(a);
  old := tok;
  tok := public.create_share(wa, comp);
  perform t.ok(tok <> old, 'after it expired, sharing again makes a new token');
  perform t.as_anon();
  perform t.ok(t.count(format('select * from public.get_shared_composition(%L)', old)) = 0,
    'the expired token stays dead');
  perform t.ok(t.count(format('select * from public.get_shared_composition(%L)', tok)) = 1,
    'the new one works');

  -- The limit of 200 counts only links that work.
  perform t.as_super();
  insert into public.documents (workshop_id, id, kind, name, schema_version, data)
    select wa, gen_random_uuid(), 'composition', 'limit-' || n, 1, '{}'
    from generate_series(1, 200) n;
  insert into public.shares (workshop_id, document_id, created_by, expires_at)
    select wa, d.id, a, now() - interval '1 day' from public.documents d where d.name like 'limit-%';
  perform t.as_user(a);
  perform t.ok(length(public.create_share(wa, (select id from public.documents where name = 'limit-1'))) = 64,
    '200 expired links hold no slot: a link can still be made');
  perform t.as_super();
  update public.shares set expires_at = now() + interval '1 day'
    where document_id in (select id from public.documents where name like 'limit-%');
  perform t.as_user(a);
  perform t.denied_with(format('select public.create_share(%L, %L)', wa, comp), 'too many links',
    '200 working links are the limit');
  perform t.as_super();
  delete from public.shares where document_id in (select id from public.documents where name like 'limit-%');
  delete from public.documents where name like 'limit-%';

  perform t.as_user(a);
  perform t.ok(t.changed(format(
    'update public.documents set deleted_at = now() where id = %L', comp)) = 1, 'a composition deleted');
  perform t.as_anon();
  perform t.ok(t.count(format('select * from public.get_shared_composition(%L)', tok)) = 0,
    'a link to a deleted composition shows nothing');
  perform t.as_user(a);
  perform t.ok(t.changed(format(
    'update public.documents set deleted_at = null where id = %L', comp)) = 1, 'and brought back');
  perform t.as_anon();
  perform t.ok(t.count(format('select * from public.get_shared_composition(%L)', tok)) = 1,
    'its link works again');
  perform t.as_super();

  -- Suspending takes effect at once, with the same token.
  perform t.as_user(d, 'aal2');
  perform public.set_account_status(a, 'suspended');
  perform t.as_anon();
  perform t.ok(t.count(format('select * from public.get_shared_composition(%L)', tok)) = 0,
    'a suspended owner''s link shows nothing');
  perform t.as_user(a);
  perform t.ok(t.count('select 1 from public.documents') = 0, 'suspended reads documents');
  perform t.denied(format(
    'insert into public.documents (workshop_id, id, kind, name, schema_version, data)
     values (%L, gen_random_uuid(), ''box'', ''x'', 1, ''{}'')', wa),
    'suspended writes documents');
  perform t.as_user(d, 'aal2');
  perform public.set_account_status(a, 'approved');
  perform t.as_anon();
  perform t.ok(t.count(format('select * from public.get_shared_composition(%L)', tok)) = 1,
    'and the link works again once approved');
  perform t.as_user(a);
  perform t.ok(t.count('select 1 from public.documents') = 2, 'approved again reads documents');
  perform t.as_super();
end $$;
rollback;

\echo all access tests passed
