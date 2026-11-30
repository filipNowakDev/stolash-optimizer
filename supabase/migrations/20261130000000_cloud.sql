-- Accounts and cloud storage (docs/PRD-cloud.md sections 4 to 6).
--
-- Every rule lives here: the client only hides buttons. Each table states its
-- own grants, because new tables are not exposed to the Data API by default.

create schema if not exists private;

create type public.account_status as enum ('pending', 'approved', 'suspended');

-- ---------------------------------------------------------------- tables

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  email text not null,
  locale text check (locale in ('en', 'pl')),
  status public.account_status not null default 'pending',
  created_at timestamptz not null default now()
);

create table public.workshops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references public.profiles on delete cascade,
  -- Nothing reads this yet; the client has no right to write it.
  plan text not null default 'free'
);

create table public.workshop_members (
  workshop_id uuid not null references public.workshops on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  role text not null check (role in ('owner', 'member')),
  primary key (workshop_id, user_id)
);
create index workshop_members_user on public.workshop_members (user_id);

create table public.workshop_preferences (
  workshop_id uuid primary key references public.workshops on delete cascade,
  settings jsonb,
  column_map jsonb,
  defaults jsonb,
  revision integer not null default 1,
  updated_at timestamptz not null default now()
);

create table public.documents (
  workshop_id uuid not null references public.workshops on delete cascade,
  id uuid not null,
  kind text not null check (kind in ('box', 'composition', 'job')),
  name text not null default '',
  schema_version integer not null,
  data jsonb not null check (pg_column_size(data) < 2000000),
  revision integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz,
  primary key (workshop_id, id)
);

create table private.platform_admins (
  user_id uuid primary key references auth.users on delete cascade
);

-- ------------------------------------------------------------- functions

-- The workshops of the caller, if the account is approved. Policies read it as a
-- subquery with no reference to the row, `workshop_id in (select private.my_workshops())`,
-- which Postgres runs once per statement instead of once per row. The status comes
-- from the table, not from the sign-in token, so suspending takes effect on the
-- account's next request.
create function private.my_workshops() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.workshop_id
  from public.workshop_members m
  join public.profiles p on p.id = m.user_id
  where m.user_id = (select auth.uid())
    and p.status = 'approved'
$$;

-- An admin needs a second factor: the token must say it was used.
create function private.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.platform_admins a
    where a.user_id = (select auth.uid())
  ) and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2';
$$;

grant usage on schema private to authenticated;
revoke execute on function private.my_workshops() from public;
revoke execute on function private.is_platform_admin() from public;
grant execute on function private.my_workshops() to authenticated;
grant execute on function private.is_platform_admin() to authenticated;

-- A new account is pending. The status is a column the user cannot write.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email)
  values (new.id, coalesce(new.email, ''));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- The server owns revision, updated_at and updated_by.
create function private.stamp_document() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.revision := 1;
  else
    new.revision := old.revision + 1;
  end if;
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

create trigger documents_stamp
  before insert or update on public.documents
  for each row execute function private.stamp_document();

create function private.stamp_preferences() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := now();
  return new;
end;
$$;

create trigger preferences_stamp
  before update on public.workshop_preferences
  for each row execute function private.stamp_preferences();

-- A workshop holds a bounded number of live documents.
create function private.limit_documents() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (
    select count(*) from public.documents d
    where d.workshop_id = new.workshop_id and d.deleted_at is null
  ) >= 5000 then
    raise exception 'document limit reached' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger documents_limit
  before insert on public.documents
  for each row execute function private.limit_documents();

-- Approving creates the personal workshop in the same transaction.
create function public.set_account_status(target uuid, new_status public.account_status)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  shop uuid;
begin
  if not private.is_platform_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  update public.profiles set status = new_status where id = target;
  if not found then
    raise exception 'no such account' using errcode = 'no_data_found';
  end if;

  if new_status = 'approved' and not exists (
    select 1 from public.workshop_members where user_id = target
  ) then
    insert into public.workshops (name, owner_id)
    select split_part(p.email, '@', 1), p.id from public.profiles p where p.id = target
    returning id into shop;
    insert into public.workshop_members (workshop_id, user_id, role)
    values (shop, target, 'owner');
    insert into public.workshop_preferences (workshop_id) values (shop);
  end if;
end;
$$;

-- The admin's list of accounts. Accounts, not their projects.
create function public.list_accounts()
returns table (id uuid, email text, status public.account_status, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    select p.id, p.email, p.status, p.created_at
    from public.profiles p
    order by p.created_at desc;
end;
$$;

-- Whether the caller is listed as an admin, to show the admin page. It reveals
-- nothing but the caller's own standing and grants nothing: the functions above
-- still demand the second factor.
create function public.am_i_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.platform_admins a where a.user_id = (select auth.uid())
  );
$$;

revoke execute on function public.am_i_admin() from public, anon;
grant execute on function public.am_i_admin() to authenticated;
revoke execute on function public.set_account_status(uuid, public.account_status) from public, anon;
revoke execute on function public.list_accounts() from public, anon;
grant execute on function public.set_account_status(uuid, public.account_status) to authenticated;
grant execute on function public.list_accounts() to authenticated;

-- ------------------------------------------------------- rights and rules

alter table public.profiles enable row level security;
alter table public.workshops enable row level security;
alter table public.workshop_members enable row level security;
alter table public.workshop_preferences enable row level security;
alter table public.documents enable row level security;
alter table private.platform_admins enable row level security;

revoke all on public.profiles, public.workshops, public.workshop_members,
  public.workshop_preferences, public.documents from anon, authenticated;
revoke all on private.platform_admins from anon, authenticated;

-- profiles: read your own row; change only the language.
grant select on public.profiles to authenticated;
grant update (locale) on public.profiles to authenticated;
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- workshops and members: read only. Changes go through functions.
grant select on public.workshops to authenticated;
grant select on public.workshop_members to authenticated;
create policy workshops_select on public.workshops for select to authenticated
  using (id in (select private.my_workshops()));
create policy members_select on public.workshop_members for select to authenticated
  using (user_id = (select auth.uid()) and workshop_id in (select private.my_workshops()));

-- preferences: read and change the three documents; the row is made on approval.
grant select on public.workshop_preferences to authenticated;
grant update (settings, column_map, defaults) on public.workshop_preferences to authenticated;
create policy preferences_select on public.workshop_preferences for select to authenticated
  using (workshop_id in (select private.my_workshops()));
create policy preferences_update on public.workshop_preferences for update to authenticated
  using (workshop_id in (select private.my_workshops()))
  with check (workshop_id in (select private.my_workshops()));

-- documents: no delete right. Deleting sets deleted_at, so other devices learn
-- of it and a mistake can be undone. workshop_id and kind never change.
grant select on public.documents to authenticated;
grant insert (workshop_id, id, kind, name, schema_version, data)
  on public.documents to authenticated;
grant update (name, schema_version, data, deleted_at) on public.documents to authenticated;
create policy documents_select on public.documents for select to authenticated
  using (workshop_id in (select private.my_workshops()));
create policy documents_insert on public.documents for insert to authenticated
  with check (workshop_id in (select private.my_workshops()));
create policy documents_update on public.documents for update to authenticated
  using (workshop_id in (select private.my_workshops()))
  with check (workshop_id in (select private.my_workshops()));
