#!/bin/sh
# Runs the backup script (run.sh for Postgres, or BACKUP_SCRIPT, e.g. d1.sh). If it fails, emails an alert (see alert.sh for the variables it needs).
# The job still exits non-zero either way, so the failed run also shows in Railway.
HERE="$(dirname "$0")"
WORK="${BACKUP_WORKDIR:-/tmp}"
LOG="$WORK/backup-run.log"

sh "$HERE/${BACKUP_SCRIPT:-run.sh}" > "$LOG" 2>&1
code=$?
cat "$LOG"
[ "$code" -eq 0 ] && exit 0

. "$HERE/alert.sh"
label="${BACKUP_PREFIX:-db}"
send_alert "Database backup FAILED ($label)" "The $label database backup failed at $(date -u +%Y-%m-%dT%H:%M:%SZ) (exit code $code).

Last output:
$(tail -n 12 "$LOG")

Check the db-backup service logs in Railway. Until it succeeds, the newest backup is out of date."
exit "$code"
