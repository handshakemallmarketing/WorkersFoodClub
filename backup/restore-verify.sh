#!/bin/sh
# Restore a database dump into a throwaway database on an ISOLATED server and check it. Never touches the source.
# Usage: DUMP_FILE=/path/x.dump RESTORE_ADMIN_URL=postgres://.../postgres sh backup/restore-verify.sh
#   or:  S3_* vars as in run.sh, with LATEST=1, to fetch the newest dump first.
# Refuses when the restore server is the source server. Prints check names, counts and PASS/FAIL only; never URLs or row data.
set -eu

: "${RESTORE_ADMIN_URL:?RESTORE_ADMIN_URL (an isolated server, database 'postgres') is required}"
SOURCE_DATABASE_URL="${SOURCE_DATABASE_URL:-}"
WORK="${RESTORE_WORKDIR:-$(mktemp -d)}"

hostport() { printf '%s' "$1" | sed -E 's#^[a-z]+://([^@]*@)?([^/?]+).*#\2#'; }
if [ -n "$SOURCE_DATABASE_URL" ] && [ "$(hostport "$SOURCE_DATABASE_URL")" = "$(hostport "$RESTORE_ADMIN_URL")" ]; then
  echo "REFUSED: the restore server is the source server"; exit 2
fi
case "$(hostport "$RESTORE_ADMIN_URL")" in *live*|*prod*) echo "REFUSED: restore server name looks like a production host"; exit 2;; esac

if [ -z "${DUMP_FILE:-}" ]; then
  [ "${LATEST:-}" = 1 ] || { echo "DUMP_FILE or LATEST=1 is required"; exit 2; }
  : "${S3_BUCKET:?}" "${S3_ENDPOINT:?}" "${AWS_ACCESS_KEY_ID:?}" "${AWS_SECRET_ACCESS_KEY:?}"
  export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-auto}"
  S3="aws s3 --endpoint-url $S3_ENDPOINT"; PREFIX="${BACKUP_PREFIX:-db}"
  newest=$($S3 ls "s3://$S3_BUCKET/$PREFIX/" | awk '{print $4}' | sort | tail -1)
  [ -n "$newest" ] || { echo "FAILED: the bucket holds no dump"; exit 1; }
  $S3 cp "s3://$S3_BUCKET/$PREFIX/$newest" "$WORK/$newest" --only-show-errors
  DUMP_FILE="$WORK/$newest"; echo "fetched: $newest"
fi
[ -s "$DUMP_FILE" ] || { echo "FAILED: dump file missing or empty"; exit 1; }

name="restore_check_$(date -u +%Y%m%d%H%M%S)_$$"
base="${RESTORE_ADMIN_URL%/*}"; target="$base/$name"
cleanup() { psql "$RESTORE_ADMIN_URL" -X -q -c "DROP DATABASE IF EXISTS \"$name\" WITH (FORCE)" >/dev/null 2>&1 || true; }
trap cleanup EXIT

psql "$RESTORE_ADMIN_URL" -X -q -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"$name\""
# Any restore error is a failure: a partial restore is not a restore.
# A dump made by a newer pg_dump can carry settings an older server rejects (transaction_timeout). Restoring through a script lets those
# version-only lines be dropped while every other error still stops the restore (ON_ERROR_STOP, single transaction).
pg_restore --no-owner --no-privileges -f "$WORK/restore.sql" "$DUMP_FILE"
grep -v -E '^SET (transaction_timeout|idle_session_timeout) = ' "$WORK/restore.sql" > "$WORK/restore.filtered.sql" || true
psql "$target" -X -q -1 -v ON_ERROR_STOP=1 -f "$WORK/restore.filtered.sql" >/dev/null
rm -f "$WORK/restore.sql" "$WORK/restore.filtered.sql"
echo "restored into a scratch database"

# The checks query the canonical tables, so a dump without them is reported as a FAIL here instead of as a SQL error.
missing=$(psql "$target" -X -At -q -c "SELECT coalesce(string_agg(t, ','), '') FROM unnest(ARRAY['application_participant','application_membership','application_authority_grant','application_access_audit','application_identity_binding','catalog_listing','schema_migration']) t WHERE to_regclass('public.'||t) IS NULL")
if [ -n "$missing" ]; then echo "required_tables_present|FAIL|missing: $missing"; echo "RESULT: FAIL"; exit 1; fi
report=$(psql "$target" -X -At -q -f "$(dirname "$0")/restore-checks.sql")
echo "$report"
echo "$report" | grep -q '|FAIL|' && { echo "RESULT: FAIL"; exit 1; }
echo "RESULT: PASS"
