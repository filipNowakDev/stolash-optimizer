-- Read-only links to a composition (docs/PRD-cloud.md section 15).
--
-- A composition has at most one link. Whoever has its token may read that one composition,
-- through one function, and nothing else: the table of links is closed to everyone but the
-- members of the workshop it belongs to. A link is switched off by revoke_share and on again
-- by create_share, which then makes a new token, so a link that was stopped never works
-- again. It also stops working when it expires, when the composition is deleted, or when the
-- account that made it is no longer approved.

create table public.shares (
  id uuid primary key default gen_random_uuid(),
  workshop_id uuid not null,
  document_id uuid not null,
  -- 64 hex characters from two random uuids: about 244 bits from the server's own
  -- strong random source. Not a hash: the owner has to be able to copy the link again.
  token text not null unique
    default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_by uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  -- One link to a composition.
  unique (workshop_id, document_id),
  foreign key (workshop_id, document_id)
    references public.documents (workshop_id, id) on delete cascade
);

alter table public.shares enable row level security;
revoke all on public.shares from anon, authenticated;

-- Members read their workshop's links. Nothing is written directly: the two functions
-- below check what a link points at, and are the only way to make or stop one.
grant select on public.shares to authenticated;
create policy shares_select on public.shares for select to authenticated
  using (workshop_id in (select private.my_workshops()));

-- Switches sharing on for a composition of the caller's workshop, and returns the token.
-- If the composition had a link that is stopped or has expired, it gets a new token: the
-- old one stays dead. If its link still works, this refuses (unique_violation), so that
-- nothing is replaced by accident.
create function public.create_share(
  p_workshop uuid,
  p_document uuid,
  p_expires timestamptz default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  made text;
begin
  -- A missing workshop is refused here too: `null not in (...)` is null, not true.
  if p_workshop is null or p_workshop not in (select private.my_workshops()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.documents d
    where d.workshop_id = p_workshop and d.id = p_document
      and d.kind = 'composition' and d.deleted_at is null
  ) then
    raise exception 'no such composition' using errcode = 'no_data_found';
  end if;
  if p_expires is not null and (p_expires <= now() or p_expires > now() + interval '1 year') then
    raise exception 'expiry must lie within the next year' using errcode = 'check_violation';
  end if;
  -- Only links that work count: a stopped or expired one holds no slot.
  if (
    select count(*) from public.shares s
    where s.workshop_id = p_workshop
      and s.revoked_at is null
      and (s.expires_at is null or s.expires_at > now())
  ) >= 200 then
    raise exception 'too many links' using errcode = 'check_violation';
  end if;

  insert into public.shares as s (workshop_id, document_id, created_by, expires_at)
  values (p_workshop, p_document, (select auth.uid()), p_expires)
  on conflict (workshop_id, document_id) do update
    set token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
        created_by = excluded.created_by,
        created_at = now(),
        expires_at = excluded.expires_at,
        revoked_at = null
    where s.revoked_at is not null
       or (s.expires_at is not null and s.expires_at <= now())
  returning s.token into made;

  if made is null then
    raise exception 'this composition already has a link' using errcode = 'unique_violation';
  end if;
  return made;
end;
$$;

-- Switches sharing off. The link stops working at once, and for good.
create function public.revoke_share(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.shares s
  set revoked_at = now()
  where s.id = p_id
    and s.workshop_id in (select private.my_workshops())
    and s.revoked_at is null;
  if not found then
    raise exception 'no such link' using errcode = '42501';
  end if;
end;
$$;

-- What a link shows: the composition as last saved, and nothing about who or where.
-- Called by anyone, so it answers only a working token, and the same empty answer
-- for every other reason.
create function public.get_shared_composition(p_token text)
returns table (name text, data jsonb, schema_version integer, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select d.name, d.data, d.schema_version, d.updated_at
  from public.shares s
  join public.documents d on d.workshop_id = s.workshop_id and d.id = s.document_id
  join public.profiles p on p.id = s.created_by
  where s.token = p_token
    and s.revoked_at is null
    and (s.expires_at is null or s.expires_at > now())
    and d.kind = 'composition'
    and d.deleted_at is null
    and p.status = 'approved'
$$;

revoke execute on function public.create_share(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.create_share(uuid, uuid, timestamptz) to authenticated;
revoke execute on function public.revoke_share(uuid) from public, anon;
grant execute on function public.revoke_share(uuid) to authenticated;
revoke execute on function public.get_shared_composition(text) from public;
grant execute on function public.get_shared_composition(text) to anon, authenticated;
