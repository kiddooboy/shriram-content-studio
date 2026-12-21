#!/usr/bin/env bash
# One-time setup of a Content Studio server (Ubuntu). Run as root:
#   sudo bash setup-server.sh <public host name>        e.g. 52-66-153-252.sslip.io or cms.shriramcredit.in
# Installs Node.js (LTS, checksum-verified) and Caddy (HTTPS with automatic certificates),
# creates the contentstudio user, its data folder and the systemd service.
# Run it again to change the host name; it keeps the data and the settings file.
set -euo pipefail
SITE="${1:?usage: setup-server.sh <public host name>}"
NODE_MAJOR="${NODE_MAJOR:-26}"
HERE="$(cd "$(dirname "$0")" && pwd)"

export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q curl xz-utils ca-certificates debian-keyring debian-archive-keyring apt-transport-https gnupg unattended-upgrades

# ---- Node.js, from nodejs.org, checked against its published checksum ----
if ! /usr/local/bin/node --version 2>/dev/null | grep -q "^v${NODE_MAJOR}\."; then
  base="https://nodejs.org/dist/latest-v${NODE_MAJOR}.x"
  sums="$(curl -fsSL "$base/SHASUMS256.txt")"
  file="$(printf '%s\n' "$sums" | awk '/linux-x64\.tar\.xz$/ {print $2}')"
  curl -fsSLo "/tmp/$file" "$base/$file"
  (cd /tmp && printf '%s\n' "$sums" | grep " ${file}\$" | sha256sum -c -)
  tar -xJf "/tmp/$file" -C /opt
  ln -sfn "/opt/${file%.tar.xz}" /opt/node
  ln -sfn /opt/node/bin/node /usr/local/bin/node
  rm -f "/tmp/$file"
fi
node --version

# ---- Caddy: HTTPS with certificates it renews itself ----
if ! command -v caddy >/dev/null; then
  if ! apt-get install -y -q caddy; then
    curl -fsSL 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -fsSL 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
    apt-get update -q && apt-get install -y -q caddy
  fi
fi
sed "s/{SITE}/${SITE}/g" "$HERE/Caddyfile" > /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
systemctl enable caddy >/dev/null
systemctl reload caddy || systemctl restart caddy

# ---- the app's user, folders and settings ----
id contentstudio >/dev/null 2>&1 || useradd --system --home /var/lib/content-studio --shell /usr/sbin/nologin contentstudio
install -d -o contentstudio -g contentstudio -m 700 /var/lib/content-studio
install -d -o root -g root -m 755 /opt/content-studio /opt/content-studio/releases
install -d -o root -g root -m 700 /etc/content-studio
if [ ! -f /etc/content-studio/env ]; then
  umask 077
  cat > /etc/content-studio/env <<EOF
# Content Studio settings. Secrets: readable by root only. Change email with deploy/set-mail.sh.
PUBLIC_URL=https://${SITE}
OWNER_EMAIL=yogeshwaran.n@shriramcredit.in
OWNER_NAME=Yogeshwaran N
JOIN_EMAIL_DOMAINS=shriramcredit.in
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=
SMTP_PASS=
EOF
else
  sed -i "s#^PUBLIC_URL=.*#PUBLIC_URL=https://${SITE}#" /etc/content-studio/env
fi
chmod 600 /etc/content-studio/env

install -m 644 "$HERE/content-studio.service" /etc/systemd/system/content-studio.service
systemctl daemon-reload
systemctl enable content-studio >/dev/null
echo "Set up for https://${SITE}. Deploy the app with deploy/deploy.sh, then set up email with deploy/set-mail.sh."
