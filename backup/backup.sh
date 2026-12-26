#!/bin/sh
# Runs the backup (run.sh). If it fails, emails an alert through Cloudflare Email Sending when configured:
#   CF_API_TOKEN (permission: Email Sending Write), CF_ACCOUNT_ID, ALERT_EMAIL (recipient),
#   ALERT_FROM (an address on a domain onboarded for Email Sending).
# The job still exits non-zero either way, so the failed run also shows in Railway.
WORK="${BACKUP_WORKDIR:-/tmp}"
LOG="$WORK/backup-run.log"

sh "$(dirname "$0")/run.sh" > "$LOG" 2>&1
code=$?
cat "$LOG"
[ "$code" -eq 0 ] && exit 0

if [ -z "${CF_API_TOKEN:-}" ] || [ -z "${CF_ACCOUNT_ID:-}" ] || [ -z "${ALERT_EMAIL:-}" ] || [ -z "${ALERT_FROM:-}" ]; then
  echo "alert not sent: CF_API_TOKEN, CF_ACCOUNT_ID, ALERT_EMAIL and ALERT_FROM are not all set"
  exit "$code"
fi

# Last lines of the log, with any connection string removed, escaped for JSON.
tail_text=$(tail -n 12 "$LOG" | tr '\t\r' '  ' | tr -d '\000-\010\013\014\016-\037' | sed -E 's#[a-z]+://[^ ]*#[redacted-url]#g' | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' | awk '{printf "%s\\n", $0}')
label="${BACKUP_PREFIX:-db}"
now=$(date -u +%Y-%m-%dT%H:%M:%SZ)
payload=$(printf '{"from":"%s","to":"%s","subject":"Database backup FAILED (%s)","text":"The %s database backup failed at %s (exit code %s).\\n\\nLast output:\\n%s\\nCheck the db-backup service logs in Railway. Until it succeeds, the newest backup is out of date."}' \
  "$ALERT_FROM" "$ALERT_EMAIL" "$label" "$label" "$now" "$code" "$tail_text")

if curl -sS -m 20 -o /dev/null -w "alert email: HTTP %{http_code}\n" -X POST https://api.cloudflare.com/client/v4/accounts/$CF_ACCOUNT_ID/email/sending/send \
  -H "Authorization: Bearer $CF_API_TOKEN" -H "Content-Type: application/json" -d "$payload"; then :; else echo "alert email could not be sent"; fi
exit "$code"
