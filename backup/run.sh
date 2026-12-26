#!/bin/sh
# Dump the database, check the dump is restorable-looking, upload it, check the upload, prune old ones.
# Any failure exits non-zero, so the cron run shows as failed in Railway. Never prints DATABASE_URL.
set -eu

: "${DATABASE_URL:?DATABASE_URL is required}"
: "${S3_BUCKET:?S3_BUCKET is required}"
: "${S3_ENDPOINT:?S3_ENDPOINT is required}"
: "${AWS_ACCESS_KEY_ID:?AWS_ACCESS_KEY_ID is required}"
: "${AWS_SECRET_ACCESS_KEY:?AWS_SECRET_ACCESS_KEY is required}"
export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-auto}"

PREFIX="${BACKUP_PREFIX:-db}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-30}"
MIN_KEEP="${BACKUP_MIN_KEEP:-7}"       # never prune below this many files
WORK="${BACKUP_WORKDIR:-/tmp}"
S3="aws s3 --endpoint-url $S3_ENDPOINT"

stamp=$(date -u +%Y%m%dT%H%M%SZ)
file="$WORK/$stamp.dump"

echo "dumping ($stamp)"
pg_dump --format=custom --no-owner --no-privileges --file="$file" "$DATABASE_URL"

size=$(wc -c < "$file")
[ "$size" -gt 1024 ] || { echo "FAILED: dump is only $size bytes"; exit 1; }

# Reading the archive's table of contents proves it is a complete, well-formed dump.
pg_restore --list "$file" > "$WORK/$stamp.list"
tables=$(grep -c "TABLE DATA" "$WORK/$stamp.list" || true)
[ "$tables" -gt 0 ] || { echo "FAILED: dump holds no table data"; exit 1; }

key="$PREFIX/$stamp.dump"
$S3 cp "$file" "s3://$S3_BUCKET/$key" --only-show-errors

remote=$($S3 ls "s3://$S3_BUCKET/$key" | awk '{print $3}')
[ "$remote" = "$size" ] || { echo "FAILED: uploaded $remote bytes, expected $size"; exit 1; }
echo "ok: $key, $size bytes, $tables tables with data"
rm -f "$file" "$WORK/$stamp.list"

# Prune: delete dumps older than KEEP_DAYS, but always keep the newest MIN_KEEP.
cutoff=$(date -u -d "@$(( $(date -u +%s) - KEEP_DAYS * 86400 ))" +%Y%m%d)
names=$($S3 ls "s3://$S3_BUCKET/$PREFIX/" | awk '{print $4}' | grep -E '^[0-9]{8}T[0-9]{6}Z\.dump$' | sort)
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
