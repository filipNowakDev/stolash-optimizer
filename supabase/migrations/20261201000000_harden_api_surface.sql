-- Hardening of the API surface (docs/PRD-cloud.md section 6a). Changes no behaviour: it
-- takes away what nobody uses, adds a second lock beside each row level security policy,
-- and makes new tables and functions closed until a migration opens them on purpose.

-- 1. Nobody calls the trigger functions. A trigger needs no EXECUTE right when it fires
--    (the right is checked once, when the trigger is made), so taking it from everyone changes
--    only who can call the function by hand.
revoke execute on function private.handle_new_user() from public, anon, authenticated;
revoke execute on function private.limit_documents() from public, anon, authenticated;
revoke execute on function private.stamp_document() from public, anon, authenticated;
revoke execute on function private.stamp_preferences() from public, anon, authenticated;

-- 2. is_platform_admin is used only inside the admin functions, which run as their owner.
--    private.my_workshops() stays callable by signed-in users: policies evaluate it with the
--    caller's own rights, and it returns that caller's workshops and nothing else.
revoke execute on function private.is_platform_admin() from public, anon, authenticated;

-- 3. Closed by default. Every function Postgres creates is executable by everyone, and
--    hosted Supabase also grants each new table and function in `public` to its API roles.
--    From here on a migration has to grant what it means to expose, as these already do.
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;

-- 4. A second lock on every table. These restrictive policies repeat what the permissive
--    ones allow. Restrictive policies are ANDed with the permissive ones, so a policy added
--    later by mistake (`using (true)`) cannot open a table beyond its own workshop or user.
create policy documents_only_members on public.documents as restrictive for all to authenticated
  using (workshop_id in (select private.my_workshops()))
  with check (workshop_id in (select private.my_workshops()));
create policy preferences_only_members on public.workshop_preferences as restrictive for all to authenticated
  using (workshop_id in (select private.my_workshops()))
  with check (workshop_id in (select private.my_workshops()));
create policy shares_only_members on public.shares as restrictive for all to authenticated
  using (workshop_id in (select private.my_workshops()))
  with check (workshop_id in (select private.my_workshops()));
create policy workshops_only_members on public.workshops as restrictive for all to authenticated
  using (id in (select private.my_workshops()))
  with check (id in (select private.my_workshops()));
create policy members_only_own on public.workshop_members as restrictive for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy profiles_only_own on public.profiles as restrictive for all to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
