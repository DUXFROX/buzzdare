#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# Database tests on a throwaway local PostgreSQL — no Docker, no Supabase account.
#
#   npm run test:db
#
# Needs PostgreSQL 15+ command-line tools (initdb, pg_ctl, psql).
# It creates a temporary database, loads a minimal imitation of Supabase
# (supabase/tests/supabase_shim.sql), applies every migration as a
# non-superuser (like Supabase does), runs supabase/tests/*.test.sql,
# then deletes everything.
# -----------------------------------------------------------------------------
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# PostgreSQL refuses to run as root: re-run as the "postgres" system user.
if [ "$(id -u)" = "0" ]; then
  if id postgres >/dev/null 2>&1; then
    STAGE="$(mktemp -d)"
    cp -r "$ROOT/supabase" "$ROOT/scripts" "$STAGE/"
    chown -R postgres "$STAGE"
    trap 'rm -rf "$STAGE"' EXIT
    runuser -u postgres -- bash "$STAGE/scripts/test-db.sh"
    exit $?
  fi
  echo "Run this script as a normal user (PostgreSQL refuses root)." >&2
  exit 1
fi

if command -v pg_ctl >/dev/null 2>&1; then
  PGBIN="$(dirname "$(command -v pg_ctl)")"
else
  PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)"
fi
if [ -z "${PGBIN:-}" ] || [ ! -x "$PGBIN/pg_ctl" ]; then
  echo "PostgreSQL tools not found. Install PostgreSQL 15+ (e.g. 'brew install postgresql@17')." >&2
  exit 1
fi

WORK="$(mktemp -d)"
PORT="${TEST_DB_PORT:-54999}"
cleanup() {
  "$PGBIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

"$PGBIN/initdb" -D "$WORK/data" -U postgres --auth=trust --encoding=UTF8 --locale=C.UTF-8 >/dev/null
"$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/server.log" -w start >/dev/null

PSQL=("$PGBIN/psql" -X -q -h "$WORK" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1)

echo "→ Supabase imitation"
"${PSQL[@]}" -f "$ROOT/supabase/tests/supabase_shim.sql"

for migration in "$ROOT"/supabase/migrations/*.sql; do
  echo "→ migration $(basename "$migration")"
  # Migrations run as app_owner, a non-superuser, like Supabase's "postgres" role.
  "${PSQL[@]}" -c "set role app_owner" -f "$migration"
done

# The dare catalog (npm run content:sql), twice: importing again must change nothing.
if [ -f "$ROOT/supabase/seed/challenges.sql" ]; then
  echo "→ dare catalog (twice)"
  "${PSQL[@]}" -c "set role app_owner" -f "$ROOT/supabase/seed/challenges.sql"
  "${PSQL[@]}" -c "set role app_owner" -f "$ROOT/supabase/seed/challenges.sql"
fi

for test_file in "$ROOT"/supabase/tests/*.test.sql; do
  echo "→ tests $(basename "$test_file")"
  "${PSQL[@]}" -f "$test_file"
done

echo "✔ database tests passed"
