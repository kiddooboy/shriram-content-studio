#!/usr/bin/env bash
# Puts a release sent by GitHub Actions (.github/workflows/deploy-server.yml) live on this server.
#
# Installed as /usr/local/sbin/content-studio-receive (setup-server.sh does it; each deploy keeps it
# up to date), and run only through the deploy key's forced command in ~ubuntu/.ssh/authorized_keys:
#   restrict,command="sudo /usr/local/sbin/content-studio-receive \"$SSH_ORIGINAL_COMMAND\"" ssh-ed25519 AAAA… content-studio-deploy
# So the key GitHub holds can do this and nothing else: no shell, no forwarding.
#
# The release arrives on standard input as a tar of index.html, server.js, server/, assets/ and
# deploy/; the argument is "deploy <commit>". If the new release doesn't start, the one before
# it is put back. The last five releases stay in /opt/content-studio/releases.
set -euo pipefail
ARG="${1:-}"
REV="${ARG#deploy }"
[[ "$ARG" == deploy\ * && "$REV" =~ ^[0-9a-f]{7,40}$ ]] || { echo "usage: deploy <commit>" >&2; exit 2; }
REV="${REV:0:7}"

prev="$(readlink -f /opt/content-studio/current 2>/dev/null || true)"
d="/opt/content-studio/releases/$(date -u +%Y%m%d-%H%M%S)-$REV"
mkdir -p "$d"
tar -x --no-same-owner -C "$d"
for f in index.html server.js; do [ -f "$d/$f" ] || { echo "The release has no $f." >&2; rm -rf "$d"; exit 1; }; done
for f in "$d"/server.js "$d"/server/*.js; do /usr/local/bin/node --check "$f"; done

ln -sfn "$d" /opt/content-studio/current
systemctl restart content-studio
ok=''
for i in $(seq 1 20); do
  if curl -fsS http://127.0.0.1:8080/healthz >/dev/null 2>&1; then ok=1; break; fi
  sleep 1
done
if [ -z "$ok" ]; then
  echo "Release $REV did not start. Putting the previous release back." >&2
  journalctl -u content-studio -n 20 --no-pager -o cat >&2 || true
  if [ -n "$prev" ] && [ -d "$prev" ]; then ln -sfn "$prev" /opt/content-studio/current; systemctl restart content-studio; fi
  exit 1
fi
systemctl is-active content-studio
journalctl -u content-studio -n 4 --no-pager -o cat
echo "Live: $REV ($d)"
ls -1dt /opt/content-studio/releases/* | tail -n +6 | xargs -r rm -rf

# keep this script in step with the release (a rename, so this run finishes on its own copy)
self=/usr/local/sbin/content-studio-receive
if [ -f "$d/deploy/receive.sh" ] && ! cmp -s "$d/deploy/receive.sh" "$self"; then
  install -m 755 "$d/deploy/receive.sh" "$self.new" && mv -f "$self.new" "$self"
fi
