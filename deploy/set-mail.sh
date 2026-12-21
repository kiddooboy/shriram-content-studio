#!/usr/bin/env bash
# Sets the Gmail account that emails sign-in codes, then sends it a test email. Run on the server:
#   sudo bash /opt/content-studio/current/deploy/set-mail.sh
# The App Password is typed here (not shown) and kept only in /etc/content-studio/env (root only).
# Make one at https://myaccount.google.com/apppasswords (the Gmail account needs 2-Step Verification).
set -euo pipefail
ENV=/etc/content-studio/env
[ "$(id -u)" = 0 ] || { echo "Run with sudo."; exit 1; }
read -rp "Gmail address that sends the codes: " USER_ADDR
[[ "$USER_ADDR" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[a-z]{2,}$ ]] || { echo "That isn't an email address."; exit 1; }
read -rsp "Its 16-letter App Password (not shown): " PASS; echo
PASS="${PASS// /}"
[ ${#PASS} -ge 16 ] || { echo "An App Password has 16 letters."; exit 1; }
tmp="$(mktemp)"; chmod 600 "$tmp"
grep -v -E '^(SMTP_USER|SMTP_PASS|MAIL_FROM)=' "$ENV" > "$tmp" || true
printf 'SMTP_USER=%s\nSMTP_PASS=%s\n' "$USER_ADDR" "$PASS" >> "$tmp"
install -m 600 -o root -g root "$tmp" "$ENV"; rm -f "$tmp"
echo "Sending a test email to $USER_ADDR ..."
val() { grep -E "^$1=" "$ENV" | tail -n 1 | cut -d= -f2-; }
# exported, not passed on the command line, so the password never shows in the process list
export SMTP_USER="$USER_ADDR" SMTP_PASS="$PASS" SMTP_HOST="$(val SMTP_HOST)" SMTP_PORT="$(val SMTP_PORT)"
/usr/local/bin/node -e '
  const M = require("/opt/content-studio/current/server/mail.js");
  const c = M.config();
  M.send(c, { to: c.user, subject: "Content Studio can send email", text: "Sign-in codes for Content Studio will come from this address.", html: "<p>Sign-in codes for Content Studio will come from this address.</p>" })
    .then(() => console.log("Sent. Check the inbox of " + c.user + "."), (e) => { console.error("Not sent: " + e.message); process.exit(1); });'
systemctl restart content-studio
sleep 2
journalctl -u content-studio -n 4 --no-pager -o cat | grep -i "email" || true
echo "Done. Content Studio now emails sign-in codes from $USER_ADDR."
