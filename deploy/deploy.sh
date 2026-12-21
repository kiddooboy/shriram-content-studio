#!/usr/bin/env bash
# Puts the committed version of this repository on the Content Studio server and restarts it.
#   deploy/deploy.sh <ssh key file> <server address> [git revision, default HEAD]
# Uncommitted changes are never sent. The last five releases stay on the server, so going back
# is: ln -sfn /opt/content-studio/releases/<older> /opt/content-studio/current && systemctl restart content-studio
set -euo pipefail
KEY="${1:?usage: deploy.sh <ssh key> <server address> [revision]}"
HOST="${2:?usage: deploy.sh <ssh key> <server address> [revision]}"
REV="$(git rev-parse --short "${3:-HEAD}")"
cd "$(git rev-parse --show-toplevel)"
for f in server.js server/*.js; do git show "$REV:$f" > /dev/null; done
echo "Deploying $REV to $HOST"
git archive --format=tar "$REV" index.html server.js server assets deploy \
  | ssh -i "$KEY" -o StrictHostKeyChecking=accept-new "ubuntu@$HOST" "sudo bash -c '
      set -e
      d=/opt/content-studio/releases/$(date -u +%Y%m%d-%H%M%S)-$REV
      mkdir -p \$d && tar -x -C \$d
      for f in \$d/server.js \$d/server/*.js; do /usr/local/bin/node --check \$f; done
      ln -sfn \$d /opt/content-studio/current
      systemctl restart content-studio
      for i in 1 2 3 4 5 6 7 8 9 10; do curl -fsS http://127.0.0.1:8080/healthz >/dev/null 2>&1 && break; sleep 1; done
      systemctl is-active content-studio
      journalctl -u content-studio -n 6 --no-pager -o cat
      ls -1dt /opt/content-studio/releases/* | tail -n +6 | xargs -r rm -rf
    '"
