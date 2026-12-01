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
| `VITE_SUPABASE_URL` | `https://REF.supabase.co` | No | `.env.local` for development; variable `SUPABASE_URL` of the GitHub environment `production` for the deployed site (section 10) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_...` | No, public by design | `.env.local`; variable `SUPABASE_PUBLISHABLE_KEY` of the GitHub environment `production` |
| Google client id | `...apps.googleusercontent.com` | No | Supabase dashboard (and `GOOGLE_CLIENT_ID` for the local stack) |
| Google client secret | `GOCSPX-...` | **Yes** | Supabase dashboard only (and `GOOGLE_CLIENT_SECRET` for the local stack, in `supabase/.env`, which git ignores) |
| Supabase access token, database password | | **Yes** | GitHub **environment secrets** of `production`, for the release (section 10). Nowhere else: not in the app, the repository or a variable. |
| Cloudflare API token | | **Yes** | The same environment's secrets. |
| Supabase project reference (`REF`), Cloudflare account id | | No | GitHub repository **variables** `SUPABASE_PROJECT_ID`, `CLOUDFLARE_ACCOUNT_ID` |
| Supabase **secret** key (`sb_secret_...`) | | **Yes** | Not needed at all. Never in the app, the repository or a variable. |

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

Then retry the latest build, or push to `main`. With both unset the app still builds, without a sign-in button.

This is how the first deploy works, built by Cloudflare. Once releases run from GitHub (section 10), set the same two values as variables `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` of the GitHub environment `production` instead (**Settings → Environments → production → Environment variables**), and disconnect Cloudflare's own build. (The old GitHub Pages site is built from the same artifact, so it will show a sign-in button that cannot finish: its address is not in Supabase's redirect list. It is there only to export old work from; unpublish it when you are done.)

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
- [ ] **Advisors → Security**: the only warnings are about the functions the app calls on purpose (`create_share`, `revoke_share`, `get_shared_composition`, `am_i_admin`, `list_accounts`, `set_account_status`). Anything else is worth reading.

Settings that the database cannot enforce, so they are checked here (the reasons are in PRD-cloud section 6a):

- [ ] **Authentication → Sign In / Providers**: *Allow anonymous sign-ins* is **off**, and the **Email** provider is **off**. Only Google is on.
- [ ] **Authentication → URL Configuration**: the redirect URLs are exact addresses, with no wildcard.
- [ ] **Project Settings → API** (Data API): the exposed schemas are `public` and `graphql_public`, and **not** `private`.
- [ ] **Database → Publications**: `supabase_realtime` lists none of `documents`, `profiles`, `shares`, `workshops`, `workshop_members`, `workshop_preferences`.
- [ ] If the dashboard offers to **enable row level security automatically on new tables**, turn it on.
- [ ] No Supabase **secret** key (`sb_secret_...`) or legacy `service_role` key is in any variable, secret or file.
- [ ] Two-factor sign-in is on for the Supabase, GitHub, Google and Cloudflare accounts, and `main` is protected (required checks, no force-push): what merges to `main` is released to production.

## 10. Releases: the database, then the site

Once this is set up, a merge to `main` releases by itself, in this order:

1. CI runs: the tests, the build, and the database rules on a fresh Postgres.
2. A job called `release` runs next. If the `production` environment has **Required reviewers** (recommended, but optional), it waits for your approval first; without them it runs at once.
3. It applies the new migrations to the Supabase project (`supabase db push`).
4. Only if that worked, it deploys the site that CI built (`wrangler deploy`).

A failed migration therefore stops the site from going out. It is one job, so one approval covers both, if you use reviewers. Nothing is installed in it: the site was built earlier, by a job that holds no secret, and the only code the release job fetches is the Supabase CLI and Wrangler, at the versions in `mise.toml` and `package.json`.

Until `SUPABASE_PROJECT_ID` is set (step 5 below) the job is skipped, so you can merge before you have done any of this.

### Set it up, in this order

The last step is the one that switches it on.

1. **A Supabase access token.** Dashboard → your avatar → **Access Tokens** → generate one, named `stolash-ci`. It acts as you across the whole Supabase account, so it goes in one place only (step 4), and you replace it if it ever leaks.
2. **A Cloudflare API token.** Dashboard → **My Profile → API Tokens → Create Token**, from the **Edit Cloudflare Workers** template, limited to your account. Note your **Account ID** (Workers & Pages overview, in the sidebar).
3. **The database password** from section 1 (or reset it under **Project Settings → Database**).
4. **A GitHub environment.** Repository **Settings → Environments → New environment**, named exactly `production`:
   - **Required reviewers**: you (optional but recommended). This is the approval of step 2 above. Without it, every merge to `main` that passes CI migrates and deploys the production database and site by itself. Note that the `build` job also uses this environment, so with reviewers it waits for the same approval.
   - **Deployment branches and tags**: *Selected branches* → `main`, so no other branch or pull request can reach the secrets.
   - **Environment secrets**: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `CLOUDFLARE_API_TOKEN`.
5. **Variables.** In the environment `production` (step 4), as environment **variables**, not secrets: `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. As **repository variables** (**Settings → Secrets and variables → Actions → Variables**): `CLOUDFLARE_ACCOUNT_ID`, and **last** `SUPABASE_PROJECT_ID` (the `REF` of section 1).
6. **Stop Cloudflare building on its own.** Worker → **Settings → Builds** → disconnect the Git repository. Otherwise Cloudflare also builds and deploys on every push, before the migration has run, and the order is lost.

Then merge anything to `main`. If the environment has required reviewers, open the run in the **Actions** tab when CI is green and press **Review deployments**; before you approve, read the migration files in that commit, because they run as the database owner. Without reviewers, the release starts by itself.

### Rules that keep it safe

- **Migrations are additive.** Add a table, a column or a function in one release; remove what it replaces in a later one. The site and the database are never updated at the same instant, and a release can fail between the two, so each must work with the other's previous version. (The first sign of getting this wrong is an error in the browser console about a missing function.)
- **Migrations only go forward.** There is no rollback. To undo something, write a new migration. Never edit one that has been applied.
- **A failed migration stops the release.** Nothing is deployed. Fix it in a new commit, or, if only the connection failed, **Re-run failed jobs**: a migration that is already applied is skipped.
- **Whoever can merge to `main` (and gets your approval, if reviewers are set) runs SQL on the production database.** That is why `main` needs its required checks (section "Keeping dependencies current") and why you read the migrations before approving.
- **Forks, pull requests and Dependabot never see the secrets.** Only the `release` job reads them, only on `main`, and only after approval if reviewers are set.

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

