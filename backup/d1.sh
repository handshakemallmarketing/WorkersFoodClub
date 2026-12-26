#!/bin/sh
# Export a Cloudflare D1 database as SQL, check it, upload it to the bucket, check the upload, prune old ones.
# Needs: CF_D1_TOKEN (permission D1 Write: export locks the database), CF_ACCOUNT_ID, D1_DATABASE_ID,
#        S3_BUCKET, S3_ENDPOINT, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY. Optional: BACKUP_PREFIX (default d1),
#        BACKUP_KEEP_DAYS (30), BACKUP_MIN_KEEP (7), BACKUP_WORKDIR (/tmp), D1_POLL_TRIES (30).
# Any failure exits non-zero. Never prints the token or the download link.
set -eu

: "${CF_D1_TOKEN:?CF_D1_TOKEN is required}"
: "${CF_ACCOUNT_ID:?CF_ACCOUNT_ID is required}"
: "${D1_DATABASE_ID:?D1_DATABASE_ID is required}"
: "${S3_BUCKET:?S3_BUCKET is required}"
: "${S3_ENDPOINT:?S3_ENDPOINT is required}"
: "${AWS_ACCESS_KEY_ID:?AWS_ACCESS_KEY_ID is required}"
: "${AWS_SECRET_ACCESS_KEY:?AWS_SECRET_ACCESS_KEY is required}"
export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-auto}"

PREFIX="${BACKUP_PREFIX:-d1}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-30}"
MIN_KEEP="${BACKUP_MIN_KEEP:-7}"
WORK="${BACKUP_WORKDIR:-/tmp}"
TRIES="${D1_POLL_TRIES:-30}"
S3="aws s3 --endpoint-url $S3_ENDPOINT"
API="https://api.cloudflare.com/client/v4/accounts/$CF_ACCOUNT_ID/d1/database/$D1_DATABASE_ID/export"

stamp=$(date -u +%Y%m%dT%H%M%SZ)
file="$WORK/$stamp.sql"
resp="$WORK/$stamp.resp.json"
echo "exporting D1 ($stamp)"

call() { # $1 = JSON body; writes $resp, fails on HTTP errors
  code=$(curl -sS -m 60 -o "$resp" -w '%{http_code}' -X POST "$API" \
    -H "Authorization: Bearer $CF_D1_TOKEN" -H "Content-Type: application/json" -d "$1") || { echo "FAILED: export request did not complete"; exit 1; }
  [ "$code" = "200" ] || { echo "FAILED: export API answered HTTP $code: $(jq -r '[.errors[]?.message] | join("; ")' "$resp" 2>/dev/null | cut -c1-200)"; exit 1; }
  [ "$(jq -r '.success' "$resp")" = "true" ] || { echo "FAILED: export API reported an error: $(jq -r '[.errors[]?.message] | join("; ")' "$resp" | cut -c1-200)"; exit 1; }
}

call '{"output_format":"polling"}'
n=0
while :; do
  status=$(jq -r '.result.status // empty' "$resp")
  url=$(jq -r '.result.result.signed_url // empty' "$resp")
  [ "$status" = "complete" ] && [ -n "$url" ] && break
  [ "$status" = "error" ] && { echo "FAILED: export reported an error: $(jq -r '.result.error // "unknown"' "$resp" | cut -c1-200)"; exit 1; }
  n=$((n + 1))
  [ "$n" -le "$TRIES" ] || { echo "FAILED: export not complete after $TRIES checks (status: ${status:-none})"; exit 1; }
  bookmark=$(jq -r '.result.at_bookmark // empty' "$resp")
  [ -n "$bookmark" ] || { echo "FAILED: export gave no bookmark to poll"; exit 1; }
  sleep "${D1_POLL_SLEEP:-2}"
  call "{\"output_format\":\"polling\",\"current_bookmark\":\"$bookmark\"}"
done

curl -sS -m 120 -f -o "$file" "$url" || { echo "FAILED: could not download the export"; exit 1; }
rm -f "$resp"

size=$(wc -c < "$file")
[ "$size" -gt 200 ] || { echo "FAILED: export is only $size bytes"; exit 1; }
tables=$(grep -c '^CREATE TABLE' "$file" || true)
[ "$tables" -gt 0 ] || { echo "FAILED: export holds no CREATE TABLE statements"; exit 1; }
rows=$(grep -c '^INSERT INTO' "$file" || true)

key="$PREFIX/$stamp.sql"
$S3 cp "$file" "s3://$S3_BUCKET/$key" --only-show-errors
remote=$($S3 ls "s3://$S3_BUCKET/$key" | awk '{print $3}')
[ "$remote" = "$size" ] || { echo "FAILED: uploaded $remote bytes, expected $size"; exit 1; }
echo "ok: $key, $size bytes, $tables tables, $rows rows"
rm -f "$file"

cutoff=$(date -u -d "@$(( $(date -u +%s) - KEEP_DAYS * 86400 ))" +%Y%m%d)
names=$($S3 ls "s3://$S3_BUCKET/$PREFIX/" | awk '{print $4}' | grep -E '^[0-9]{8}T[0-9]{6}Z\.sql$' | sort)
total=$(printf '%s\n' "$names" | grep -c . || true)
removable=$(( total - MIN_KEEP ))
for name in $names; do
  [ "$removable" -gt 0 ] || break
  day=${name%%T*}
  if [ "$day" -lt "$cutoff" ]; then
    $S3 rm "s3://$S3_BUCKET/$PREFIX/$name" --only-show-errors
    echo "pruned $name"
    removable=$(( removable - 1 ))
  fi
done
echo "done: $total backups kept (before pruning)"
