# Setting up the cloud: Supabase, Google, the domain

A checklist, in order. Do it once; about an hour, most of it waiting for DNS. Design and reasons: [PRD-cloud.md](PRD-cloud.md). Dashboard menus move around; where a label here is missing, search the dashboard for the word in **bold**.

Two names are used throughout. Replace them with yours.

| Name | Here | Where it comes from |
|---|---|---|
| `SITE` | `https://stolash.filipnowakdev.pl` | Step 5 |
| `REF` | the project reference, 20 letters, such as `abcdefghijklmnopqrst` | Step 1 |

The app needs only two values at build time. Everything else is set in dashboards.

## Variables, and where each one goes

| Variable | Value | Secret? | Where it is set |
|---|---|---|---|
| `VITE_SUPABASE_URL` | `https://REF.supabase.co` | No | `.env.local` for development; GitHub repository **variable** `SUPABASE_URL` for the deployed site |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_...` | No, public by design | `.env.local`; GitHub repository **variable** `SUPABASE_PUBLISHABLE_KEY` |
| Google client id | `...apps.googleusercontent.com` | No | Supabase dashboard (and `GOOGLE_CLIENT_ID` for the local stack) |
| Google client secret | `GOCSPX-...` | **Yes** | Supabase dashboard only (and `GOOGLE_CLIENT_SECRET` for the local stack, in `supabase/.env`, which git ignores) |
| Supabase **secret** key (`sb_secret_...`), database password, access token | | **Yes** | Never in the app, the repository or a GitHub variable. The secret key is not needed at all. |

Do not use the legacy `anon` and `service_role` keys.

## 1. Supabase project

1. Sign up at supabase.com, with two-factor sign-in turned on for your account.
2. **New project.** Choose the **EU** region (Frankfurt or similar), the free plan, and a long generated database password. Keep the password in a password manager; the app never uses it.
3. When it is ready, open **Project Settings → General** and note the **Reference ID**: that is `REF`.
4. **Project Settings → API Keys**: copy the **publishable** key (`sb_publishable_...`). The project URL is `https://REF.supabase.co`.

## 2. Database

Install the Supabase CLI ([docs](https://supabase.com/docs/guides/local-development/cli/getting-started)), then, in the repository:

```sh
supabase login
supabase link --project-ref REF        # asks for the database password
supabase db push                       # applies supabase/migrations
```

Check in the dashboard: **Table Editor** shows `profiles`, `workshops`, `workshop_members`, `workshop_preferences`, `documents`, each marked as having row level security. Then run **Advisors → Security** and read what it says; it should list nothing about these tables.

Every later schema change is a new file in `supabase/migrations/`, tested with `supabase/tests/run.sh`, then applied with `supabase db push`. Never edit a file that has been pushed.

## 3. Google sign-in

In [Google Cloud console](https://console.cloud.google.com), with two-factor sign-in on:

1. Create a project, for example `stolash`.
2. **Google Auth Platform** (or **APIs & Services → OAuth consent screen**): user type **External**; app name `Stolash Optimizer`; support and developer contact addresses are yours. Under **Authorized domains** add `filipnowakdev.pl` (and `supabase.co`, if it asks).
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

## 5. Domain and GitHub Pages

1. At your DNS provider for `filipnowakdev.pl`, add:

   | Type | Name | Value |
   |---|---|---|
   | `CNAME` | `stolash` | `filipnowakdev.github.io` |

   Do **not** point it at the repository name; the target is always the account's `github.io` host.
2. GitHub, your **account** settings → **Pages → Add a domain**: verify `filipnowakdev.pl` with the TXT record GitHub shows. This stops anyone else claiming subdomains of it.
3. Repository **Settings → Pages**: Source **GitHub Actions** (already set). **Custom domain**: `stolash.filipnowakdev.pl`, Save. When the certificate is ready (minutes, sometimes an hour), tick **Enforce HTTPS**. With the Actions deployment no `CNAME` file is needed.
4. The site is now served from the root of the domain, not from `/stolash-optimizer/`. The build uses relative paths, so it works in both places.

**Work saved in a browser stays with the old address.** `localStorage` belongs to the origin, so `filipnowakdev.github.io/stolash-optimizer` and `SITE` do not share it. **Do the export before step 3**, because once the custom domain is on, GitHub redirects the old address and its stored work can no longer be reached: on the old address, menu → **Save the workspace**; on the new one, menu → **Open a workspace**. Once per browser you used.

## 6. Build variables for the deployed site

Repository **Settings → Secrets and variables → Actions → Variables** (the **Variables** tab, not Secrets): add

- `SUPABASE_URL` = `https://REF.supabase.co`
- `SUPABASE_PUBLISHABLE_KEY` = the publishable key

The CI build reads them, and the next deploy of `main` has the cloud features. With both unset the app still builds, without a sign-in button.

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
- [ ] Go offline (dev tools), edit, come back online: the header says "Offline", then "Saved".
- [ ] Edit the same box on two computers offline: one keeps its name, the other is kept as "... (copy)", and a notice says so.
- [ ] Suspend the second account; its next request returns nothing.
- [ ] **Advisors → Security** is clean.

## If something fails

| Symptom | Likely cause |
|---|---|
| No sign-in button | The two variables were empty at build time. Check the repository variables and rerun the deploy. |
| Google says `redirect_uri_mismatch` | The redirect URI in the Google client is not exactly `https://REF.supabase.co/auth/v1/callback`. |
| After Google, the app opens on the wrong page or Supabase says the URL is not allowed | The address is missing from Supabase **Redirect URLs**, or the trailing slash differs. |
| "The account could not be checked" | The migrations were not pushed, or the project is paused (free plan, after a week idle): restore it in the dashboard. |
| Approved, but the header never says "Saved" | Open dev tools, Console: a `permission denied` or `42501` error means a grant is missing; rerun `supabase db push` and the tests. |
| The admin page asks for a code that never works | The phone's clock is off, or the authenticator app holds an older secret: remove the factor under **Authentication → Users** and enrol again. |
| HTTPS cannot be enforced | DNS has not reached GitHub yet, or the CNAME points elsewhere. Wait, and check with `dig stolash.filipnowakdev.pl`. |

## Keeping dependencies current

`.github/dependabot.yml` opens a weekly pull request for npm packages and for GitHub Actions: minor and patch updates grouped, majors one by one. `.github/workflows/dependabot-automerge.yml` turns on auto-merge for the grouped ones. Three settings in the repository make it work, and none can be set from a file:

1. **Settings → General → Pull Requests → Allow auto-merge**: on.
2. **Settings → Branches → Add rule** for `main`: require status checks `build` and `database` to pass before merging. Without this, auto-merge has nothing to wait for. Add `stack` too if you want a Supabase change to hold a dependency update back, at the cost of a Supabase CLI release stopping them.
3. **Settings → Advanced Security**: turn on **Dependabot alerts** and **Dependabot security updates**, so that a known vulnerability gets its own pull request at once, outside the weekly schedule.

The tests are the safety net. A dependency update merges only when the unit tests, the production build and the database rules pass, so keep them honest.

