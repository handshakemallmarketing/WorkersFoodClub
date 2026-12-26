#!/bin/sh
# Watchdog: emails an alert if the newest backup in the bucket is older than MAX_AGE_HOURS (default 36),
# or if the bucket cannot be read or holds none. Catches a backup job that never started or never ran.
# Exits non-zero on a problem, so the run also shows as failed in Railway.
HERE="$(dirname "$0")"
. "$HERE/alert.sh"
: "${S3_BUCKET:?S3_BUCKET is required}"
: "${S3_ENDPOINT:?S3_ENDPOINT is required}"
export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-auto}"
PREFIX="${BACKUP_PREFIX:-db}"
MAX_AGE_HOURS="${MAX_AGE_HOURS:-36}"
EXT="${BACKUP_EXT:-dump}"   # dump for Postgres backups, sql for D1 exports
label="$PREFIX"

problem() {
  echo "PROBLEM: $1"
  send_alert "Database backup MISSING ($label)" "$1

Checked at $(date -u +%Y-%m-%dT%H:%M:%SZ). Look at the db-backup service in Railway: is its schedule on, and did its last run start?"
  exit 1
}

if ! listing=$(aws s3 --endpoint-url "$S3_ENDPOINT" ls "s3://$S3_BUCKET/$PREFIX/" 2>&1); then
  # aws exits non-zero both for an empty folder (no output) and for a real error (with output).
  [ -n "$listing" ] && problem "Could not list the backup bucket: $(echo "$listing" | tail -n 3)"
  problem "No backup files found under $PREFIX/ in the bucket."
fi
newest=$(echo "$listing" | awk '{print $4}' | grep -E "^[0-9]{8}T[0-9]{6}Z\.$EXT\$" | sort | tail -n 1)
[ -n "$newest" ] || problem "No backup files found under $PREFIX/ in the bucket."

# Age in hours from the UTC stamp in the file name (portable: no date -d).
age=$(echo "${newest%.$EXT}" | awk -v now="$(date -u +%s)" '{
  y=substr($0,1,4)+0; m=substr($0,5,2)+0; d=substr($0,7,2)+0
  hh=substr($0,10,2)+0; mi=substr($0,12,2)+0; ss=substr($0,14,2)+0
  if (m<=2) { y-=1; m+=12 }
  days = int(365*y) + int(y/4) - int(y/100) + int(y/400) + int((153*(m-3)+2)/5) + d - 719469 + 0
  printf "%d", (now - (days*86400 + hh*3600 + mi*60 + ss)) / 3600 }')
echo "newest backup: $newest, about $age hours old (limit $MAX_AGE_HOURS)"
[ "$age" -le "$MAX_AGE_HOURS" ] || problem "The newest backup under $PREFIX/ is $newest, about $age hours old (limit $MAX_AGE_HOURS hours). The backup job may not be running."
echo "ok"
