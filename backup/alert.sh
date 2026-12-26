# Shared by backup.sh and check.sh. send_alert SUBJECT BODY emails the alert through Cloudflare Email Sending.
# Needs CF_API_TOKEN (Email Sending Write), CF_ACCOUNT_ID, ALERT_EMAIL, ALERT_FROM. Never fails the caller.
send_alert() {
  if [ -z "${CF_API_TOKEN:-}" ] || [ -z "${CF_ACCOUNT_ID:-}" ] || [ -z "${ALERT_EMAIL:-}" ] || [ -z "${ALERT_FROM:-}" ]; then
    echo "alert not sent: CF_API_TOKEN, CF_ACCOUNT_ID, ALERT_EMAIL and ALERT_FROM are not all set"
    return 0
  fi
  # Connection strings removed, control characters dropped, escaped for JSON.
  body=$(printf '%s\n' "$2" | tr '\t\r' '  ' | tr -d '\000-\010\013\014\016-\037' | sed -E 's#[a-z]+://[^ ]*#[redacted-url]#g' | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' | awk '{printf "%s\\n", $0}')
  payload=$(printf '{"from":"%s","to":"%s","subject":"%s","text":"%s"}' "$ALERT_FROM" "$ALERT_EMAIL" "$1" "$body")
  if curl -sS -m 20 -o /dev/null -w "alert email: HTTP %{http_code}\n" -X POST "https://api.cloudflare.com/client/v4/accounts/$CF_ACCOUNT_ID/email/sending/send" \
    -H "Authorization: Bearer $CF_API_TOKEN" -H "Content-Type: application/json" -d "$payload"; then :; else echo "alert email could not be sent"; fi
  return 0
}
