# Stolash Optimizer

Turns a PRO100 v5 formatka list into a strip order, a finished-parts list and a cut map.
Runs entirely in the browser. Specification: [docs/PRD.md](docs/PRD.md).

**Status:** v1 features implemented. Not yet checked against real PRO100 sample files.

## Setup

Tool versions are managed by [mise](https://mise.jdx.dev), dependencies by Yarn.

```sh
mise trust
mise install
yarn install
```

## Commands

| Command | Does |
|---|---|
| `yarn dev` | Development server |
| `yarn test` | Tests |
| `yarn build` | Type check and production build into `dist/` |
| `yarn preview` | Serve the built `dist/` |

## Layout

| Path | Contents |
|---|---|
| `src/core` | Pure logic: parse, classify, pack, order rows |
| `src/i18n` | English and Polish strings |
| `src/store` | `ProjectStore`, `LibraryStore` and their `localStorage` implementations |
| `src/cloud` | Optional accounts and cloud storage: Supabase sign-in and the sync layer |
| `supabase` | Database migrations and their access tests |
| `src/ui` | React components |

## Cloud (optional)

Without an account nothing leaves the browser. With the two variables in
[`.env.example`](.env.example) set, the app offers Google sign-in; approved accounts keep
boxes, compositions and settings in Supabase, synced behind the local copy. Design and setup
steps: [docs/PRD-cloud.md](docs/PRD-cloud.md). An approved account can also make a read-only link to a composition, to look at, print drawings and make cut lists from (PRD-cloud section 15). **Setting up Supabase, Google, Cloudflare and the variables: [docs/SETUP-cloud.md](docs/SETUP-cloud.md).**

| Command | Does |
|---|---|
| `supabase/tests/run.sh` | Applies the migrations to a throwaway database on any Postgres (`PGHOST`, `PGUSER` set) and runs the access tests |
| `supabase start` and `supabase db reset` | Local Supabase stack, with the migrations applied |
| `supabase/tests/stack.sh` | The cloud tests against that stack: real sign-in, second factor and Data API (needs Docker) |

## Deployment

GitHub Actions tests and builds every push and pull request.

The site is served by Cloudflare Workers as static files ([wrangler.jsonc](wrangler.jsonc)), built from `main` by Workers Builds. Settings in the Cloudflare dashboard:

| Setting | Value |
|---|---|
| Worker name | `stolash-optimizer` |
| Production branch | `main` |
| Build command | `yarn test && yarn build` |
| Deploy command | `yarn wrangler deploy` |
| Root directory | `/` |

GitHub Actions also still publishes `main` to GitHub Pages, until saved work has been moved to the new address.
