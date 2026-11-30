#!/usr/bin/env bash
# Runs src/cloud/stack.test.ts against the local Supabase stack: the real sign-in service,
# the real Data API, the migrations as applied by `supabase db reset`. Needs Docker and
# the Supabase CLI. The database is reset first, so the test starts from nothing.
set -euo pipefail
cd "$(dirname "$0")/../.."

supabase status >/dev/null 2>&1 || supabase start
supabase db reset

# The names of the keys differ between CLI versions.
eval "$(supabase status -o env)"
export STACK_URL="${API_URL:?no API_URL in supabase status}"
export STACK_PUBLISHABLE_KEY="${PUBLISHABLE_KEY:-${ANON_KEY:?no publishable or anon key}}"
export STACK_SECRET_KEY="${SECRET_KEY:-${SERVICE_ROLE_KEY:?no secret or service role key}}"
export STACK_DB_URL="${DB_URL:?no DB_URL in supabase status}"

yarn vitest run src/cloud/stack.test.ts
