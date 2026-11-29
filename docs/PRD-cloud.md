# Stolash Optimizer: accounts and cloud storage

| | |
|---|---|
| Status | Proposal, nothing built |
| Date | 2026-11-29 |
| Follows | PRD.md section 16, PRD-designer.md phase 7 |

## 1. Decision: Supabase

The app is a static front end, the data is JSON documents, and the target is workshops with members and a subscription. That needs sign-in, per-row access rules, and relations between users, workshops and documents, without a server of our own. Supabase gives all of it on Postgres.

| Option | Verdict |
|---|---|
| **Supabase** | Chosen. Auth, Postgres, row level security (RLS), local development stack, plain SQL migrations. The database can be moved to any Postgres; the auth rules would need porting. |
| Firebase | Does not pause when idle. Access rules are its own language, and memberships and billing fit a document store less well. The best second choice. |
| PocketBase | One binary, cheap. We would run the server, TLS, updates and backups. |
| Cloudflare D1 | No RLS and no built-in user accounts: we would write and secure an API. |
| Neon | Postgres with RLS. Its auth and data API were not evaluated in detail. |

### Free plan limits that matter

Checked on supabase.com on 2026-11-29.

| Limit | Consequence |
|---|---|
| 500 MB database | Enough for thousands of projects. |
| 50,000 monthly users, 5 GB egress | Not a concern. |
| Paused after a week of low activity | Acceptable while testing: the app keeps working from its local copy. Restore from the dashboard. |
| No automatic backups | We make our own (section 9). |
| 2 active projects | One production project. Development uses the local stack. |

Take Pro (from $25 a month: no pausing, daily backups kept 7 days) before the first paying workshop.

## 2. Principles

1. **Local first stays.** No account is needed. A guest uses the app as today and nothing is sent anywhere.
2. **The database enforces access.** Hiding a button is not security. Every rule is an RLS policy or a grant, and has a test.
3. **The workshop owns the data from the first day.** Each approved user gets a personal workshop. Adding members later needs no data migration.
4. **Calculation stays in the browser.** The server stores documents.
5. **Optional at build time.** Without the Supabase variables the app builds with no cloud features, so forks and tests need no cloud.

## 3. Sign-in

**Google sign-in first.** It sends no email, so it needs no mail provider.

**Email sign-in later**, with a six-digit code rather than a link (a link can open in another browser than the one that asked). Supabase's built-in mail sends only to the project's own team and only a few messages an hour, so this needs a custom SMTP provider and a domain. Add CAPTCHA (Turnstile or hCaptcha) with it.

PRD.md section 16 says magic link; this replaces it.

## 4. Admin approval

Anyone may register. A new account is `pending` and can read its own profile and nothing else.

| Status | Can |
|---|---|
| `pending` | See "waiting for approval". Use the app as a guest does. |
| `approved` | Read and write the documents of its workshops. |
| `suspended` | Nothing in the cloud. Takes effect on the next request. |

- A trigger on `auth.users` creates the profile.
- The status is a column the user has no right to update. It is never kept in `user_metadata`, which the user can edit.
- Policies read the status from the table, not from the sign-in token, so suspending does not wait for the token to expire.
- Admins are rows in `private.platform_admins`, added by hand in the SQL editor. No admin address is written in this public repository.
- Admin actions require a second factor (TOTP).
- The admin page lists accounts and approves or suspends them. **An admin sees accounts, not other people's projects.**
- First version: the admin looks at the pending list. Later: an Edge Function emails the admin on each registration.

The "before user created" auth hook is not used: it can only reject a registration, not hold it for review.

## 5. Data model

| Today (localStorage) | In the cloud |
|---|---|
| Library boxes | `documents`, kind `box` |
| Compositions | `documents`, kind `composition` |
| Cut-list job (memory only) | `documents`, kind `job` |
| Settings, column map, box defaults | `workshop_preferences` |
| Language | `profiles.locale` |
| Box being edited | Stays on the device |

One `documents` table holds `jsonb`, because the app already has versioned JSON objects with UUIDs and nothing queries inside them. The primary key is `(workshop_id, id)`: restoring the same backup file into two accounts must not collide.

Sketch, to be turned into migrations:

```sql
create schema private;
create type public.account_status as enum ('pending', 'approved', 'suspended');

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
  plan text not null default 'free'
);

create table public.workshop_members (
  workshop_id uuid references public.workshops on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  role text not null check (role in ('owner', 'member')),
  primary key (workshop_id, user_id)
);

create table public.workshop_preferences (
  workshop_id uuid primary key references public.workshops on delete cascade,
  settings jsonb,
  column_map jsonb,
  defaults jsonb,
  revision integer not null default 1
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
```

## 6. Access rules

```sql
create function private.is_member(workshop uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.workshop_members m
    join public.profiles p on p.id = m.user_id
    where m.workshop_id = workshop
      and m.user_id = (select auth.uid())
      and p.status = 'approved'
  );
$$;

grant usage on schema private to authenticated;
revoke execute on function private.is_member(uuid) from public;
grant execute on function private.is_member(uuid) to authenticated;

alter table public.documents enable row level security;

revoke all on public.documents from anon, authenticated;
grant select on public.documents to authenticated;
grant insert (workshop_id, id, kind, name, schema_version, data)
  on public.documents to authenticated;
grant update (name, schema_version, data, deleted_at)
  on public.documents to authenticated;

create policy documents_select on public.documents for select to authenticated
  using (private.is_member(workshop_id));
create policy documents_insert on public.documents for insert to authenticated
  with check (private.is_member(workshop_id));
create policy documents_update on public.documents for update to authenticated
  using (private.is_member(workshop_id))
  with check (private.is_member(workshop_id));
```

- A trigger sets `revision`, `updated_at` and `updated_by`; the client cannot.
- No delete right: deleting sets `deleted_at`, so other devices learn of it and mistakes can be undone. A scheduled job purges old rows.
- Every other table follows the same pattern. `profiles`: read own row (admins read all), update `locale` only. `workshops` and `workshop_members`: read only; changes go through functions.
- Admin functions (`set_account_status`) check inside that the caller is a platform admin with a second factor. Approving creates the personal workshop and the owner membership in the same transaction.
- New tables are not exposed to the Data API by default, so each migration states its grants.
- A trigger limits the number and total size of documents per workshop.

## 7. Automatic saving

The designer reads the draft, compositions and defaults synchronously at first render. So the local store stays what the views read, and a sync layer runs behind it.

```
views -> LibraryStore / ProjectStore -> local copy (localStorage, later IndexedDB)
                                             |
                                        sync layer <-> Supabase
```

- **Save:** write locally at once, queue the document, send about 2 s after the last change and when the tab is hidden. The queue survives a reload and being offline.
- **Load:** on start, on sign-in and when the tab regains focus, fetch ids and revisions, then only what changed. No realtime subscriptions yet.
- **Conflict:** an update names the revision it was based on. If the server has moved on, keep both: the server's version under its id, the local one as a copy. This replaces "last write wins" from PRD.md section 16, which would silently lose work once a workshop has several people.
- **Shown state:** saved, saving, offline, or conflict, in the header.
- **First sign-in:** ask whether to upload what is already in this browser.
- **Shared computer:** the local copy is kept per user id and removed at sign-out, after unsent changes are sent or the user agrees to lose them. Guest data is separate.
- **Older app, newer data:** a document with an unknown `schema_version` is left alone. It is never treated as deleted or overwritten. Only an explicit delete deletes.
- **Whole-list saves:** `saveCompositions` takes the whole shelf, so the sync layer compares compositions one by one.

### Cut-list jobs

Today a visit starts empty and the job is never stored, and a job holds the imported table. For a signed-in user a job gets an id and a name and is saved automatically; a visit still starts empty, with a list of saved jobs to open. Results are not stored: they are recalculated.

This changes PRD.md sections 14, 15 and acceptance criterion 9 ("the user's file is not sent anywhere") for signed-in users only. Guests keep that promise.

## 8. Security outside the database

- **Own domain before real users.** All GitHub Pages sites of one account share the origin `<user>.github.io`, so any of them could read the sign-in token in localStorage.
- **Static host with headers**, for example Cloudflare. GitHub Pages cannot set `Content-Security-Policy` with `frame-ancestors` or other security headers, and its terms restrict running a commercial SaaS on it (check the current wording before charging).
- **Keys:** only the publishable key (`sb_publishable_...`) is in the build. It is public by design. The secret key is never in the front end or the repository. Do not use the legacy `anon` and `service_role` keys, which are being retired.
- **Redirect URLs:** list the exact production and local addresses.
- **Dashboard accounts** (Supabase, GitHub, Google, domain) have two-factor sign-in: whoever holds them holds all data.
- **Personal data (GDPR):** EU region, a privacy notice, account deletion, and data export (the workspace file already does most of it). Needed before people other than the owner register.
- Run Supabase's security advisor after every schema change.

## 9. Backups

On the free plan, a nightly `pg_dump`, encrypted, stored somewhere private. **Not as an artifact or file of this repository: it is public.** Use a private repository or object storage, and restore once to prove it works.

## 10. Subscription (later)

- The subscription belongs to the workshop. The owner pays.
- A payment provider's webhook, verified in an Edge Function, writes the plan. The client has no right to write it.
- Limits are enforced in the database, not only in the interface.
- A lapsed subscription makes the workshop read-only. Reading and export are never blocked.
- Choose the provider then; a merchant of record (Paddle, Lemon Squeezy) handles VAT for you, Stripe leaves it to you.
- The code is Apache-2.0 and public, so anyone may host their own copy. What is sold is the hosted service.

## 11. Testing

- Migrations in `supabase/migrations`, tools through mise, local stack with Docker.
- Database tests (`supabase test db`, pgTAP) in CI, for each table and each of: guest, pending, approved, suspended, member of another workshop, admin. Includes the attacks: approving oneself, moving a document to another workshop, writing `plan`, reading others' rows.
- Sync layer tested with a fake remote: offline, conflict, reload with a queue, sign-out, unknown schema version.
- Existing tests run with no Supabase variables.

## 12. Phases

| Phase | Delivers | Done when |
|---|---|---|
| 1 | Schema, policies, database tests, local stack, CI | All access tests pass |
| 2 | Google sign-in, pending screen, admin page | A second account is useless until approved |
| 3 | Sync of boxes, compositions and preferences | Work made on one computer appears on another, offline edits included |
| 4 | Saved cut-list jobs | PRD.md updated, guest sends nothing |
| 5 | Domain, headers, backups with a tested restore, privacy notice, account deletion | Others may register |
| 6 | Workshop members and invitations | Two people share a workshop |
| 7 | Subscription, Supabase Pro | First payment |

New members invited in phase 6 still need admin approval until decided otherwise.

## 13. To decide

1. Google sign-in only at first, or email codes from the start (needs a domain and mail provider)?
2. Save cut-list jobs automatically, as above, or only on a "Save" button?
3. Which domain, and move hosting at phase 5?

## 14. What the owner has to set up

1. A Supabase project in an EU region.
2. A Google OAuth client, with its id and secret entered in the Supabase dashboard.
3. Docker for the local stack.
4. A domain, by phase 5.
