#!/usr/bin/env bash
# Runs the migrations and the access tests on a plain Postgres, against a throwaway
# database. Usage: PGHOST=... PGUSER=... supabase/tests/run.sh
# The real thing, on Supabase's own stack, is `supabase db reset && supabase test db`.
set -euo pipefail
cd "$(dirname "$0")/.."
db="stolash_test_$$"
trap 'dropdb --if-exists "$db"; psql -d postgres -qc "drop role if exists anon" -c "drop role if exists authenticated" -c "drop role if exists service_role"' EXIT
createdb "$db"
export PGDATABASE="$db"
psql -v ON_ERROR_STOP=1 -q -f tests/auth_stub.sql
for f in migrations/*.sql; do psql -v ON_ERROR_STOP=1 -q -f "$f"; done
psql -v ON_ERROR_STOP=1 -q -f tests/access.sql
psql -v ON_ERROR_STOP=1 -q -f tests/surface.sql
