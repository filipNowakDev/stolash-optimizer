# Stolash Optimizer: accounts and cloud storage

| | |
|---|---|
| Status | Phases 1 to 3 built (section 12); the rest proposed. Tested against Supabase's local stack in CI. Deployed on Cloudflare with a hosted project: Google sign-in, the second factor and self-approval work (2026-11-30); sync between two devices is not yet checked. |
| Date | 2026-11-29, hosting changed 2026-11-30 |
| Follows | PRD.md section 16, PRD-designer.md phase 7 |

**Scope for now:** a private, non-commercial project by one person. No company, no payments, no own domain, free plans only. Registration is open, but only accounts the owner approves get anything. Workshops with a subscription remain a possible later step (section 10).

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

The free plan is what we use. Pro (from $25 a month: no pausing, daily backups kept 7 days) matters only if it ever becomes commercial.

## 2. Principles

1. **Local first stays.** No account is needed. A guest uses the app as today and nothing is sent anywhere.
2. **The database enforces access.** Hiding a button is not security. Every rule is an RLS policy or a grant, and has a test.
3. **The workshop owns the data from the first day.** Each approved user gets a personal workshop. Adding members later needs no data migration.
4. **Calculation stays in the browser.** The server stores documents.
5. **Optional at build time.** Without the Supabase variables the app builds with no cloud features, so forks and tests need no cloud.

## 3. Sign-in

**Google only.** It sends no email, so it needs no mail provider and no domain. This replaces the magic link of PRD.md section 16.

- Ask for `openid`, `email` and `profile` only. These need no Google app review.
- Publish the consent screen. In testing mode only listed test users can sign in.
- Without brand verification, Google's screen may not show the app's name and logo, and may name the Supabase project's address instead. Accepted for now.
- Disable Supabase's email sign-up, so Google is the only way in.

Email sign-in, if ever wanted, needs a mail provider, a domain and CAPTCHA.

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
create function private.my_workshops() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.workshop_id
  from public.workshop_members m
  join public.profiles p on p.id = m.user_id
  where m.user_id = (select auth.uid())
    and p.status = 'approved'
$$;

grant usage on schema private to authenticated;
revoke execute on function private.my_workshops() from public;
grant execute on function private.my_workshops() to authenticated;

alter table public.documents enable row level security;

revoke all on public.documents from anon, authenticated;
grant select on public.documents to authenticated;
grant insert (workshop_id, id, kind, name, schema_version, data)
  on public.documents to authenticated;
grant update (name, schema_version, data, deleted_at)
  on public.documents to authenticated;

create policy documents_select on public.documents for select to authenticated
  using (workshop_id in (select private.my_workshops()));
create policy documents_insert on public.documents for insert to authenticated
  with check (workshop_id in (select private.my_workshops()));
create policy documents_update on public.documents for update to authenticated
  using (workshop_id in (select private.my_workshops()))
  with check (workshop_id in (select private.my_workshops()));
```

- Policies ask `workshop_id in (select private.my_workshops())`, a subquery that does not mention the row. Postgres runs it once per statement, as a hashed subplan, not once per row (checked with `explain analyze` over 20,000 rows: one loop).
- A trigger sets `revision`, `updated_at` and `updated_by`; the client cannot.
- No delete right: deleting sets `deleted_at`, so other devices learn of it and mistakes can be undone. A scheduled job purges old rows.
- Every other table follows the same pattern. `profiles`: read own row (admins read all), update `locale` only. `workshops` and `workshop_members`: read only; changes go through functions.
- Admin functions (`set_account_status`) check inside that the caller is a platform admin with a second factor. Approving creates the personal workshop and the owner membership in the same transaction.
- New tables are not exposed to the Data API by default, so each migration states its grants.
- A trigger limits the number and total size of documents per workshop.

## 6a. Hardening of the API surface

`supabase/migrations/20261201000000_harden_api_surface.sql` changes no behaviour. It removes what nobody uses and makes what a later migration adds closed by default.

- **Nobody calls the trigger functions.** `handle_new_user`, `limit_documents`, `stamp_document`, `stamp_preferences` and `is_platform_admin` are executable by no API role. A trigger's function needs no `EXECUTE` right when the trigger fires (the right is checked once, when the trigger is made), so they keep working; a test adds an account as a role with no such right and checks the profile appears.
- **One helper stays callable.** `private.my_workshops()` is run by the row level security policies with the caller's own rights, so signed-in users must be able to execute it. It returns the caller's workshops and nothing else, and `private` is not an exposed schema.
- **The six public functions are the only ones the API can run.** `get_shared_composition` for guests; `am_i_admin`, `create_share`, `list_accounts`, `revoke_share`, `set_account_status` for signed-in users. Each checks who is asking before it does anything.
- **A second lock on every table.** Beside each permissive policy there is a restrictive one that repeats it. Restrictive policies are ANDed with the permissive ones, so a policy added later by mistake (`using (true)`) cannot open a table past its workshop or user. `force row level security` is not used: the functions that run as the table owner (to approve an account, to read a share) rely on being outside the policies.
- **Closed by default.** Postgres makes every new function executable by everyone, and hosted Supabase also grants every new table and function in `public` to its API roles. Default privileges now take both back, so a table or function a later migration creates is invisible to the API until that migration grants it on purpose.

### The surface, as a test

`supabase/tests/surface.sql` states the whole exposed surface as lists: every table has row level security and two kinds of policy, a guest holds nothing, a signed-in user reads six tables and writes only the columns named, exactly these functions run for each role, and nothing is a view. A migration that adds a table without row level security, or opens a function, fails there until the list is changed on purpose. It also attacks each lock: the trigger functions called by hand, truncate and delete on every table, a mistaken `using (true)` policy on each table, and the defaults for a table and a function created next. Each of these was checked by undoing the lock.

### Settings in the dashboards that this cannot enforce

Checked by hand, in [SETUP-cloud.md](SETUP-cloud.md) section 9: anonymous sign-ins off, the Email provider off, only `public` (and `graphql_public`) in the exposed schemas, none of our tables in the realtime publication, exact redirect URLs, and two-factor sign-in on every account that can reach the project.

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
- **Sign-in with guest work in the browser:** ask whether to upload it. If not, set it aside and bring it back at sign-out. A browser with no work is not asked.
- **Shared computer:** the local copy is kept per user id and removed at sign-out, after unsent changes are sent or the user agrees to lose them. Guest data is separate.
- **Older app, newer data:** a document with an unknown `schema_version` is left alone. It is never treated as deleted or overwritten. Only an explicit delete deletes.
- **Whole-list saves:** `saveCompositions` takes the whole shelf, so the sync layer compares compositions one by one.

### Cut-list jobs

Today a visit starts empty and the job is never stored, and a job holds the imported table. For a signed-in user a job gets an id and a name and is saved automatically; a visit still starts empty, with a list of saved jobs to open. Results are not stored: they are recalculated.

This changes PRD.md sections 14, 15 and acceptance criterion 9 ("the user's file is not sent anywhere") for signed-in users only. Guests keep that promise.

## 8. Hosting and landing page

Cloudflare Workers with static assets, on the free plan, built and deployed from this repository by Workers Builds. Setup: [SETUP-cloud.md](SETUP-cloud.md). No own domain: the address is `stolash-optimizer.<account>.workers.dev`. Cloudflare's docs direct new projects to Workers rather than Pages.

There is no Worker script, only the files in `dist/` (`wrangler.jsonc`). Requests for static assets are free and unlimited; the free plan also gives 3,000 build minutes a month. Checked on developers.cloudflare.com on 2026-11-30.

| Address | Content | Source |
|---|---|---|
| `/` | Landing page: what the app does, screenshots, "Open the app", privacy note | `index.html`, `src/landing/` |
| `/app/` | The app | `app/index.html`, `src/main.tsx` as now |
| `/privacy/` | Privacy note | `privacy/index.html` |

Until the landing page exists, the app is at `/`.

- One Vite build with several HTML entries and one deployment. GitHub Actions still runs the tests.
- The landing page is static HTML and Tailwind with a small script for English and Polish. It loads no React and no Supabase.
- Check that the HiGHS file loads in the deployed site, and again from `/app/` after the move.
- The only sign-in redirect addresses are the production address (`/`, later `/app/`) and the local one, each listed in Supabase with its trailing slash.

### Moving from GitHub Pages

localStorage belongs to the origin, so work in a browser does **not** follow to the new address. Export the workspace file on the old site and import it on the new one. GitHub Pages keeps publishing, without cloud features, until that is done; then remove its deployment from CI, or leave a page there that points to the new address.

### Security outside the database

- **Own origin.** The app no longer shares its origin, and so its sign-in token, with other sites. Add no third-party scripts all the same.
- **Security headers** can come from a `public/_headers` file: a `Content-Security-Policy` that limits scripts, connections and framing. **Not added yet.**
- **What gates a deployment.** Workers Builds runs the unit tests and the build; it does not wait for the database tests in GitHub Actions. Require them on `main` with a branch rule.
- **Keys:** only the publishable key (`sb_publishable_...`) is in the build. It is public by design. The secret key is never in the front end or the repository. Do not use the legacy `anon` and `service_role` keys, which are being retired.
- **Dashboard accounts** (Cloudflare, Supabase, GitHub, Google) have two-factor sign-in: whoever holds them holds all data or the site itself.
- **Personal data:** other people's accounts and projects are stored, company or not. EU region, a short privacy note (who runs it, what is stored, how to have it deleted), account deletion. Export exists already: the workspace file.
- Run Supabase's security advisor after every schema change.

## 9. Backups

On the free plan, a nightly `pg_dump`, encrypted, stored somewhere private. **Not as an artifact or file of this repository: it is public.** Use a private repository or object storage, and restore once to prove it works.

## 10. Subscription (not planned now)

Nothing is built for it beyond `workshops.plan`, which the client cannot write. If it ever becomes commercial, first settle: a legal form for taking money, a payment provider, Supabase Pro, a domain, and a check that the hosting terms allow commercial use. A subscription would belong to the workshop, and a lapsed one would leave reading and export working.

## 11. Testing

Four layers, each catching what the one below cannot.

| Layer | What it proves | Where | Runs |
|---|---|---|---|
| Access rules and the surface | Each role sees and changes only what it may, the exposed surface equals a list in `supabase/tests/surface.sql`, including the attacks: approving oneself, moving a document to another workshop, writing `plan`, reading others' rows, a suspended account at once | `supabase/tests/access.sql`, run by `run.sh` on plain Postgres with a stand-in for Supabase's `auth` schema | CI job `database`, no Docker |
| Sync engine | Offline, reload with a queue, conflict, delete, newer schema, first sign-in | `src/cloud/sync.test.ts`, with a fake server | `yarn test` |
| Convergence | Three browsers doing random work with lost networks and reloads end up equal to each other and to the server, and no work is lost unseen. 80 seeded runs; a failure names its seed | `src/cloud/convergence.test.ts` | `yarn test` |
| The stack | Real sign-in, a real TOTP second factor, the Data API, row level security, `SupabaseRemote`, the `Cloud` class and two browsers syncing through the real database | `src/cloud/stack.test.ts`, run by `supabase/tests/stack.sh` | CI job `stack` (Docker); not a condition of deploying |

Convergence has two halves. With each document edited by one browser only, the outcome is exactly predictable, so it is compared with a model and no conflict may occur. With everyone editing the same documents, the check is that all agree, that every name was saved by somebody, and that every saved version is still there, was edited into a later one by a browser that had it, or was deleted by one that had it.

The tests were checked by breaking the code: ignoring remote deletions, not noting what was pulled, and letting a conflict overwrite the server each make them fail.

Not covered: two tabs of one browser sharing one queue (the engine does not handle it yet), Google's own sign-in screen, and the pages' look. Before inviting anyone, run the checklist in [SETUP-cloud.md](SETUP-cloud.md).

Existing tests run with no Supabase variables.

## 12. Phases

| Phase | Delivers | Done when |
|---|---|---|
| 0 | Deployment to Cloudflare Workers; landing page, app moved to `/app/` | Deployed; work imported at the new address; HiGHS runs |
| 1 | Schema, policies, database tests, local stack, CI | All access tests pass |
| 2 | Google sign-in, pending screen, admin page | A second account is useless until approved |
| 3 | Sync of boxes, compositions and preferences | Work made on one computer appears on another, offline edits included |
| 4 | Saved cut-list jobs | PRD.md updated, guest sends nothing |
| 5 | Backups with a tested restore, privacy note, account deletion | Others may be approved |
| Later | Workshop members; subscription | Not scheduled |

Phase 0 needs no Supabase and can ship on its own.

## 12a. What is built, and how it differs

- `supabase/migrations`: the schema and rules of sections 5 and 6, plus `list_accounts` and `am_i_admin` for the admin page.
- `supabase/tests`: access tests for guest, pending, approved, suspended, another workshop's member and admin, including the attacks of section 11. They are plain SQL run by `supabase/tests/run.sh` on any Postgres, with a small stand-in for Supabase's `auth` schema, so CI needs no Docker stack. **Instead of pgTAP**; `supabase test db` is not wired up.
- `src/cloud`: Google sign-in, the pending and suspended screens, the admin page (accounts, second factor), and the sync layer of section 7 for boxes, compositions, defaults, settings and the column map. Tested against a fake server, and by random work on three browsers (section 11).
- `src/cloud/stack.test.ts` and `supabase/tests/stack.sh`: the same code against the real local stack, in CI job `stack`: password sign-in, a real second factor, the Data API with row level security, and two browsers syncing. Its first run found one thing, that the local stack needs the email provider on for the test users, which production keeps off. Google sign-in on the hosted project works; sync there is not yet checked between two devices.
- Not built yet: the landing page and `/app/` move (phase 0); saved cut-list jobs (phase 4); backups, privacy note and account deletion (phase 5); `profiles.locale` (the language stays on the device).
- Sign-out removes the account's work from the browser, after sending what is waiting or asking. Only an explicit sign-out does: an expired session leaves the copy, so nothing unsent is lost. Other open tabs are not cleared.
- Releases (`release` job in `.github/workflows/ci.yml`; setup in SETUP-cloud.md section 10): after CI passes on `main` (and the owner approves, if the `production` environment has required reviewers), the migrations are applied, and only then is the site deployed. Secrets live in a GitHub environment, not in the repository.
- Read-only links to a composition (section 15), built on top of phase 3: a `shares` table and three functions (`create_share`, `revoke_share`, `get_shared_composition`), the share dialog for owners, and the same app in a read-only mode for whoever opens a link.
- Conflicts keep the server's version under its id and the local one as a copy named "... (copy)", as section 7 says. A deletion made elsewhere loses to an edit made here. Preferences are last writer wins.

## 13. Decisions

Made on 2026-11-29:

- Google sign-in only.
- No own domain.
- Non-commercial; registrations approved by the owner.
- Landing page in this repository, on the same site.

Made on 2026-11-30:

- Cloudflare Workers instead of GitHub Pages, also instead of the `stolash.filipnowakdev.pl` subdomain considered earlier that day.
- Free plans only.

Open:

1. Save cut-list jobs automatically (assumed), or only on a "Save" button?
2. Which contact address goes in the public privacy note?

## 14. What the owner has to set up

Step by step, with every variable and where it goes: [SETUP-cloud.md](SETUP-cloud.md).

1. A Cloudflare account connected to this repository (phase 0).
2. A Supabase project in an EU region (phase 2).
3. A Google OAuth client, with its id and secret entered in the Supabase dashboard (phase 2).
4. The two build variables in Cloudflare (phase 2).
5. Optional: Docker for the local stack; `supabase/tests/run.sh` needs only Postgres.

## 15. Read-only links to a composition

A signed-in owner can switch sharing on for a composition, which gives it one link. Whoever opens it, with no account, can look at the composition in the front and plan views and in 3D, print its drawings, see its parts, hardware and shopping list, and make its cut lists. They cannot change the composition, and nothing of theirs is mixed into it.

### What a link is

`https://stolash.filipnowakdev.pl/#share=<token>`. The token is 64 hex characters, made of two random uuids, about 244 bits from the server's own strong random source. It is the only credential.

- **After the `#`.** A browser never sends the fragment to any server, so the token is in no web server's log and not in a `Referer` header. The page reads it and asks the database.
- **One door.** Guests have no right to any table. They can call exactly one function, `get_shared_composition(token)`, which returns the composition's name, data, schema version and time, and nothing about the workshop, the owner or other documents. It gives the same empty answer to every failure, so a wrong token and a stopped link look alike.
- **Live, not a snapshot.** The link shows the version in the cloud when it is opened. An edit the owner makes appears there after it syncs (about two seconds). This is what a preview is for; a frozen copy would be a separate feature.
- **One link per composition.** A unique key on the composition. Sharing is on or off: while it is on, a second `create_share` is refused, so nothing is replaced by accident.
- **Who may switch it on.** An approved member of the workshop, through `create_share`, for a composition that is in the cloud and not deleted. The dialog first sends what is waiting, and says to wait if the composition has not reached the cloud.
- **Who may see and switch it off.** Members of the workshop: they read their workshop's links through RLS, and stop one through `revoke_share`. Nobody has any right to write the table directly, so a token, an expiry, the composition it points at and the stopped state cannot be edited.
- **A stopped link never comes back.** Switching sharing on again makes a new token for the same link. Whoever kept the old address gets nothing, which is the point of stopping a link that has leaked.

### When a link stops working

Right away, with no cache to wait out, when: the owner switches sharing off (for good), its expiry passes (7 days, 30 days or none; at most a year; after that, switching on again makes a new token), the composition is deleted (the same link works again if the composition is brought back), or the account that made it is suspended (it works again once approved). A workshop may have 200 working links; stopped and expired ones hold no slot.

### What the viewer gets

The same app in a read-only mode, so everything that already draws and counts is the same code:

- The composition view without its editors: no adding or removing boxes, no parameters, no plinth settings, no undo, no dragging (a box can be picked, to see which it is and how big), no list of other compositions.
- "Drawings for printing" and "Make cut lists", which take the composition into the cut-list page and the optimizer.
- No design page, no import of other files beside the composition's own parts, no workspace file, no box defaults.
- The composition lives in memory in a library of its own. The visitor's own saved boxes and compositions are neither shown nor touched, and nothing is written to them, even by the owner opening their own link.
- The cut lists use the **visitor's own** settings (saw kerf, boards, banding), not the owner's. The share carries the composition only.

### What it does not protect

- **Anyone with the link can open it, and can pass it on.** There are no passwords and no per-person access. Treat it as you would treat a shared photo: stop it when it has done its job.
- **The visitor can keep what they see**: drawings printed, parts copied. A read-only mode in a browser cannot prevent that; it prevents changing the owner's composition, and that is enforced by the database, not by hiding buttons: a guest has no way to write.
- **Bandwidth.** A link serves the whole composition (up to 2 MB) to anyone holding it, as often as they ask, and the free plan allows 5 GB of egress a month. Stop a link that is being used more than it should be.
- **No count of who looked.**
- **Availability.** A link works only while the Supabase project is up. On the free plan a project left idle is paused (section 1); a visit through a link counts as activity.

### What was checked when this was reviewed

- **Privileges as hosted Supabase sets them.** Its default grants to `anon` and `authenticated` were recreated on a plain Postgres before the migrations, and the result listed: a guest can execute `get_shared_composition` and nothing else, nobody has blanket `PUBLIC` execute, and on `shares` only `authenticated` can read.
- **Two requests turning sharing on at the same instant.** Of 30 races, exactly one created the link and the other was refused each time, and every composition ended with one row.
- **Hostile tokens** (quotes, `%`, `_`, 64 non-ASCII characters, a 3 MB token): no rows, no error, the table untouched, 0.1 s.
- **Hostile composition data.** Nothing in the app turns a composition's text into HTML or a URL, and a name containing `<script>` is shown as text. Data that cannot be drawn gives a message, not a blank page (an error boundary around the viewer).

### Testing

`supabase/tests/access.sql` covers the rules: a guest opens a good link and nothing else, and not the table; another workshop's member and a pending account cannot make, see or stop one; a second link to a composition whose link works is refused; a token, an expiry, the target and the stopped state cannot be written directly; a stopped or expired link shows nothing and its old token stays dead after sharing is switched on again; deleted-composition and suspended-owner links show nothing, and work again when they should. `src/cloud/stack.test.ts` does it through the real API. `Shared.test.tsx` and `CompositionView.readOnly.test.tsx` check the viewer: what is missing, that a dragged box does not move, that the visitor's own work is not touched.
