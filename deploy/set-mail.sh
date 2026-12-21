#!/usr/bin/env bash
# Sets the Gmail account that emails sign-in codes. Run on the server:
#   sudo bash /opt/content-studio/current/deploy/set-mail.sh
# It sends a test email to the primary administrator's work email first, and saves the settings
# only if that worked. The App Password is typed here (not shown) and kept only in
# /etc/content-studio/env (root only). Make one at https://myaccount.google.com/apppasswords
# (the Gmail account needs 2-Step Verification turned on).
set -euo pipefail
ENV=/etc/content-studio/env
[ "$(id -u)" = 0 ] || { echo "Run with sudo."; exit 1; }
val() { grep -E "^$1=" "$ENV" | tail -n 1 | cut -d= -f2-; }
read -rp "Gmail address that sends the codes: " USER_ADDR
USER_ADDR="$(printf '%s' "$USER_ADDR" | tr -d '[:space:]')"
[[ "$USER_ADDR" =~ ^[^@]+@[^@]+\.[A-Za-z]{2,}$ ]] || { echo "That isn't an email address."; exit 1; }
read -rsp "Its 16-letter App Password (not shown): " PASS; echo
PASS="$(printf '%s' "$PASS" | tr -d '[:space:]')"
[ ${#PASS} -ge 16 ] || { echo "An App Password has 16 letters."; exit 1; }
TO="$(val OWNER_EMAIL)"; TO="${TO:-$USER_ADDR}"

echo "Sending a test email to $TO ..."
# exported, not on the command line, so the password never shows in the process list
export SMTP_USER="$USER_ADDR" SMTP_PASS="$PASS" SMTP_HOST="$(val SMTP_HOST)" SMTP_PORT="$(val SMTP_PORT)" TEST_TO="$TO"
/usr/local/bin/node -e '
  const M = require("/opt/content-studio/current/server/mail.js");
  const c = M.config(), p = "Content Studio sign-in codes will come from " + c.user + ". If this landed in Junk, mark it Not junk.";
  M.send(c, { to: process.env.TEST_TO, subject: "Content Studio can send email", text: p, html: "<p>" + p + "</p>" })
    .then(() => console.log("Sent."), (e) => { console.error("Not sent: " + e.message + "\nNothing was changed. Check the address and App Password and try again."); process.exit(1); });'

tmp="$(mktemp)"; chmod 600 "$tmp"
grep -v -E '^(SMTP_USER|SMTP_PASS)=' "$ENV" > "$tmp" || true
printf 'SMTP_USER=%s\nSMTP_PASS=%s\n' "$USER_ADDR" "$PASS" >> "$tmp"
install -m 600 -o root -g root "$tmp" "$ENV"; rm -f "$tmp"
systemctl restart content-studio
sleep 2
systemctl is-active --quiet content-studio || { journalctl -u content-studio -n 20 --no-pager -o cat; exit 1; }
echo "Done. Content Studio now emails sign-in codes from $USER_ADDR."
echo "Check $TO for the test email (and the Junk folder)."
