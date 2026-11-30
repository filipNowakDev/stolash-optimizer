# Setting up the cloud: Supabase, Google, Cloudflare

A checklist, in order. Do it once; about an hour. Design and reasons: [PRD-cloud.md](PRD-cloud.md). Dashboard menus move around; where a label here is missing, search the dashboard for the word in **bold**.

Two names are used throughout. Replace them with yours.

| Name | Here | Where it comes from |
|---|---|---|
| `SITE` | `https://stolash-optimizer.ACCOUNT.workers.dev` | Step 5. Do step 5 first if you want to know the address before steps 3 and 4 |
| `REF` | the project reference, 20 letters, such as `abcdefghijklmnopqrst` | Step 1 |

The app needs only two values at build time. Everything else is set in dashboards.

## Variables, and where each one goes

| Variable | Value | Secret? | Where it is set |
|---|---|---|---|
| `VITE_SUPABASE_URL` | `https://REF.supabase.co` | No | `.env.local` for development; Cloudflare **build variable** for the deployed site |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_...` | No, public by design | `.env.local`; Cloudflare **build variable** |
| Google client id | `...apps.googleusercontent.com` | No | Supabase dashboard (and `GOOGLE_CLIENT_ID` for the local stack) |
| Google client secret | `GOCSPX-...` | **Yes** | Supabase dashboard only (and `GOOGLE_CLIENT_SECRET` for the local stack, in `supabase/.env`, which git ignores) |
| Supabase **secret** key (`sb_secret_...`), database password, access token | | **Yes** | Never in the app, the repository or a build variable. The secret key is not needed at all. |

Do not use the legacy `anon` and `service_role` keys.

## 1. Supabase project

1. Sign up at supabase.com, with two-factor sign-in turned on for your account.
2. **New project.** Choose the **EU** region (Frankfurt or similar), the free plan, and a long generated database password. Keep the password in a password manager; the app never uses it.
3. When it is ready, open **Project Settings → General** and note the **Reference ID**: that is `REF`.
4. **Project Settings → API Keys**: copy the **publishable** key (`sb_publishable_...`). The project URL is `https://REF.supabase.co`.

## 2. Database

`mise install` provides the Supabase CLI, at the version pinned in `mise.toml`. In the repository:

```sh
supabase login
supabase link --project-ref REF        # asks for the database password
supabase db push --remote              # applies supabase/migrations
```

Check in the dashboard: **Table Editor** shows `profiles`, `workshops`, `workshop_members`, `workshop_preferences`, `documents`, each marked as having row level security. Then run **Advisors → Security** and read what it says; it should list nothing about these tables.

Every later schema change is a new file in `supabase/migrations/`, tested with `supabase/tests/run.sh`, then applied with `supabase db push --remote`. Never edit a file that has been pushed.

## 3. Google sign-in

In [Google Cloud console](https://console.cloud.google.com), with two-factor sign-in on:

1. Create a project, for example `stolash`.
2. **Google Auth Platform** (or **APIs & Services → OAuth consent screen**): user type **External**; app name `Stolash Optimizer`; support and developer contact addresses are yours. If it asks for **Authorized domains**, add `REF.supabase.co`.
3. **Data access / Scopes**: only `openid`, `email` and `profile`. These need no Google review.
4. **Publish the app** (status "In production"). In testing mode only listed test users can sign in.
5. **Clients → Create client**, type **Web application**:
   - Authorized JavaScript origins: `SITE` and `http://localhost:5173`
   - Authorized redirect URIs: `https://REF.supabase.co/auth/v1/callback` (and `http://127.0.0.1:54321/auth/v1/callback` for the local stack)
6. Copy the client id and the client secret.

Without Google's brand verification the consent screen may show `REF.supabase.co` instead of the app name. This is accepted (PRD section 3).

## 4. Supabase Auth settings

In the Supabase dashboard, **Authentication**:

1. **Sign In / Providers → Google**: enable it, paste the client id and secret.
2. **Sign In / Providers → Email**: turn it **off**, so Google is the only way in.
3. **URL Configuration**: **Site URL** `SITE/`. **Redirect URLs**: add `SITE/` and `http://localhost:5173/`. The app returns to the page it was opened from, so every address people sign in from must be listed, with the trailing slash. When the app moves to `/app/` (PRD phase 0), add `SITE/app/` and drop the old one.
4. **Multi-factor**: make sure **TOTP** is enabled. The admin page needs it.

## 5. Cloudflare

1. Sign up at dash.cloudflare.com, with two-factor sign-in on.
2. **Workers & Pages → Create application → Import a repository.** Give the GitHub app access to this repository only.
3. Settings:

   | Setting | Value |
   |---|---|
   | Worker name | `stolash-optimizer` (must match `wrangler.jsonc`) |
   | Production branch | `main` |
   | Build command | `yarn test && yarn build` |
   | Deploy command | `yarn wrangler deploy` |
   | Root directory | `/` |

4. Turn off builds for other branches.
5. Deploy. The address shown, `...workers.dev`, is `SITE`.

**Work saved in a browser stays with the old address.** `localStorage` belongs to the origin, so the old GitHub Pages site and `SITE` do not share it. On the old address, menu → **Save the workspace**; on the new one, menu → **Open a workspace**. Once per browser you used.

## 6. Build variables for the deployed site

In the Worker, **Settings → Build → Variables and secrets** (the *build* variables, not the runtime ones): add

- `VITE_SUPABASE_URL` = `https://REF.supabase.co`
- `VITE_SUPABASE_PUBLISHABLE_KEY` = the publishable key

Then retry the latest build, or push to `main`. With both unset the app still builds, without a sign-in button. The GitHub repository variables of the same purpose (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`) feed only the old GitHub Pages site: leave them unset.

## 7. Local development

```sh
cp .env.example .env.local        # fill in the two values
yarn dev                          # http://localhost:5173
```

To work against your own Supabase project, use the project's URL and publishable key. To use a throwaway local stack instead (needs Docker):

```sh
printf 'GOOGLE_CLIENT_ID=...\nGOOGLE_CLIENT_SECRET=...\n' > supabase/.env
supabase start                    # prints the local URL and publishable key
supabase db reset                 # applies the migrations
```

and put the printed URL (`http://127.0.0.1:54321`) and key in `.env.local`. `supabase/tests/stack.sh` then runs the cloud tests against that stack. Without Docker, `supabase/tests/run.sh` still runs the access tests on any Postgres: set `PGHOST` and `PGUSER` first.

## 8. Make yourself the admin

1. Open the deployed site and sign in with Google. You are now a `pending` account, which is correct.
2. In the Supabase dashboard open **SQL Editor** and run, with your address:

   ```sql
   insert into private.platform_admins (user_id)
   select id from auth.users where email = 'you@example.com';
   ```

   Your address stays in the database, not in this public repository.
3. Reload the app. An **Accounts** button appears. Open it: it asks for a second factor. Choose **Set up an authenticator app**, scan the picture, type the code.
4. Approve your own account in the list. The header now says **Saved to the cloud**.

Approving anyone else later: they sign in, you open **Accounts**, press **Approve**. Admin actions always need the code, and you see accounts, never anyone's projects.

## 9. Check that it works

- [ ] Signed out, the app works as before and sends nothing (browser dev tools, Network: no request to `supabase.co`).
- [ ] A second Google account stays "Waiting for approval" and sees nothing; after approval it gets its own empty workshop.
- [ ] Make a box on one computer; it appears on another after sign-in.
- [ ] A browser with no work signs in without being asked to upload; after sign-out it is empty again.
- [ ] Go offline (dev tools), edit, come back online: the header says "Offline", then "Saved".
- [ ] Edit the same box on two computers offline: one keeps its name, the other is kept as "... (copy)", and a notice says so.
- [ ] Suspend the second account; its next request returns nothing.
- [ ] Read-only links (they need the second migration, `supabase db push --remote` again): in the composition view, **Share a link** → **Create a link**; open the address in a private window with nobody signed in. It shows the composition with no editors, and its drawings and cut lists work. Stop sharing, reload that window: "This link does not work". Create a link again: the address is a new one, and the old one still does not work.
- [ ] **Advisors → Security** is clean.

## If something fails

| Symptom | Likely cause |
|---|---|
| No sign-in button | The two variables were empty at build time. Check the Cloudflare build variables and retry the build. |
| Google says `redirect_uri_mismatch` | The redirect URI in the Google client is not exactly `https://REF.supabase.co/auth/v1/callback`. |
| After Google, the app opens on the wrong page or Supabase says the URL is not allowed | The address is missing from Supabase **Redirect URLs**, or the trailing slash differs. |
| "The account could not be checked" | The migrations were not pushed, or the project is paused (free plan, after a week idle): restore it in the dashboard. |
| Approved, but the header never says "Saved" | Open dev tools, Console: a `permission denied` or `42501` error means a grant is missing; rerun `supabase db push --remote` and the tests. |
| The admin page asks for a code that never works | The phone's clock is off, or the authenticator app holds an older secret: remove the factor under **Authentication → Users** and enrol again. |
| The Cloudflare build fails on the name | The Worker's name differs from `name` in `wrangler.jsonc`. |

## Keeping dependencies current

`.github/dependabot.yml` opens a weekly pull request for npm packages and for GitHub Actions: minor and patch updates grouped, majors one by one. `.github/workflows/dependabot-automerge.yml` turns on auto-merge for the grouped ones. Three settings in the repository make it work, and none can be set from a file:

1. **Settings → General → Pull Requests → Allow auto-merge**: on.
2. **Settings → Branches → Add rule** for `main`: require status checks `build` and `database` to pass before merging. Cloudflare deploys whatever reaches `main`, so this is also what keeps a failing database test from being released. Without this, auto-merge has nothing to wait for. Add `stack` too if you want a Supabase change to hold a dependency update back, at the cost of a Supabase CLI release stopping them.
3. **Settings → Advanced Security**: turn on **Dependabot alerts** and **Dependabot security updates**, so that a known vulnerability gets its own pull request at once, outside the weekly schedule.

The tests are the safety net. A dependency update merges only when the unit tests, the production build and the database rules pass, so keep them honest.

