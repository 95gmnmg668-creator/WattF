#!/bin/bash
# Installs one version of WattF on a Raspberry Pi, as root.
#   update.sh                     the version that someone approved on the screen
#   update.sh --first <commit>    the first one, without starting it (see install.sh)
# The old version keeps running until the new one is ready. If the new one does not work, the old one comes back.
set -euo pipefail
umask 022

ROOT=/opt/wattf
DATA=/var/lib/wattf
BACKUPS=/var/backups/wattf
UNITS=/etc/systemd/system
REPO=95gmnmg668-creator/WattF
PORT=4780

sha='' problem='' switched='' old='' first=''

say() {
  # one step, so the screen never reads half a file. Every text here is our own, without quotes
  printf '{"phase":"%s","sha":"%s","at":%s000,"problem":"%s"}\n' "$1" "$sha" "$(date +%s)" "${2-}" > "$ROOT/status.tmp"
  chmod 644 "$ROOT/status.tmp"
  mv "$ROOT/status.tmp" "$ROOT/status.json"
  [ -z "${2-}" ] || echo "$2"
}

stop_with() { problem=$1; exit 1; }

get() { curl -fsSL --retry 3 --retry-delay 5 --connect-timeout 20 --max-time 600 "$@"; }

# The scripts and services belong to the version. On the way back the old ones return too.
use() {
  install -d -m 755 "$ROOT/bin"
  install -m 755 "$1"/pi/{update,wait-for-clock}.sh "$ROOT/bin/"
  install -m 755 "$1/pi/wattf" /usr/local/bin/wattf
  install -m 644 "$1"/pi/wattf{.service,-update.path,-update.service} "$UNITS/"
  ln -sfn "$1" "$ROOT/current.new"
  mv -T "$ROOT/current.new" "$ROOT/current"
  systemctl daemon-reload
}

# Answers three times in a row, so a version that keeps falling over does not count.
works() {
  local good=0
  for _ in {1..100}; do
    if curl -fs --max-time 10 -o /dev/null "http://127.0.0.1:$PORT/api/state"; then
      good=$((good + 1))
      [ $good -ge 3 ] && return 0
    else
      good=0
    fi
    sleep 3
  done
  return 1
}

finish() {
  local code=$?
  trap - EXIT
  set +e
  if [ $code -ne 0 ]; then
    if [ -n "$switched" ]; then
      use "$old"
      systemctl restart wattf
      rm -rf "${ROOT:?}/versions/$sha"
    fi
    say failed "${problem:-Er ging iets mis.}"
  fi
  rm -rf "$ROOT/versions/new" "$ROOT/work"
  exit $code
}

as_builder() {
  # sees no readings and no keys, and packages run no scripts of their own
  runuser -u wattf-build -- env -i HOME="$ROOT/work/home" PATH="$1/node/bin:/usr/bin:/bin" npm_config_cache="$ROOT/work/home/npm" npm_config_update_notifier=false "${@:2}"
}

main() {
  mkdir -p "$ROOT/versions"
  exec 9> "$ROOT/lock"
  flock -n 9 || { echo 'Er wordt al een versie geplaatst.'; exit 1; }
  if [ "${1-}" = --first ]; then
    first=1 sha=${2-}
  else
    # written by WattF, so nothing in it is trusted but the commit
    sha=$(head -c 40 "$DATA/update-request" | tr -dc 0-9a-f)
    rm -f "$DATA/update-request"
  fi
  trap finish EXIT
  [[ $sha =~ ^[0-9a-f]{40}$ ]] || { sha=''; stop_with 'De aanvraag klopt niet.'; }
  say busy
  [ -L "$ROOT/current" ] && old=$(readlink -f "$ROOT/current")
  if [ "$old" = "$ROOT/versions/$sha" ]; then say done; return; fi

  # only what is on main now: GitHub also hands out commits that nobody approved
  local newest
  newest=$(get -H 'Accept: application/vnd.github.sha' "https://api.github.com/repos/$REPO/commits/main") || stop_with 'GitHub antwoordt niet.'
  [ "$newest" = "$sha" ] || stop_with 'Er is intussen een nieuwere versie.'
  [ "$(df -Pm "$ROOT" | awk 'NR==2{print $4}')" -ge 1000 ] || stop_with 'De geheugenkaart is bijna vol.'

  local new=$ROOT/versions/new work=$ROOT/work
  rm -rf "$new" "$work"
  mkdir -p "$new" "$work/home"
  get -o "$work/wattf.tar.gz" "https://codeload.github.com/$REPO/tar.gz/$sha" || stop_with 'Downloaden lukt niet.'
  tar -xzf "$work/wattf.tar.gz" -C "$new" --strip-components=1 --no-same-owner
  grep -q "^$sha " "$new/server/version.txt" || stop_with 'De download klopt niet.'
  cp -r "$new/pi" "$work/pi"

  local node arch check
  case $(uname -m) in aarch64) arch=arm64 ;; x86_64) arch=x64 ;; *) stop_with 'Dit is geen 64-bits systeem.' ;; esac
  node=$(head -n 1 "$new/pi/node.txt")
  check=$(awk -v a="$arch" '$1 == a {print $2}' "$new/pi/node.txt")
  if [ ! -x "$ROOT/node/$node/bin/node" ]; then
    get -o "$work/node.tar.xz" "https://nodejs.org/dist/$node/node-$node-linux-$arch.tar.xz" || stop_with 'Node.js downloaden lukt niet.'
    echo "$check  $work/node.tar.xz" | sha256sum -c --quiet || stop_with 'De download van Node.js klopt niet.'
    mkdir -p "$work/node" "$ROOT/node"
    tar -xJf "$work/node.tar.xz" -C "$work/node" --strip-components=1 --no-same-owner
    rm -rf "${ROOT:?}/node/$node"
    mv "$work/node" "$ROOT/node/$node"
  fi
  ln -s "../../node/$node" "$new/node"

  chown -R wattf-build: "$new" "$work/home"
  cd "$new"
  as_builder "$new" npm ci --ignore-scripts --no-audit --no-fund --loglevel=error --no-progress || stop_with 'De onderdelen ophalen lukt niet.'
  as_builder "$new" npx --no-install vite build --logLevel warn || stop_with 'Het scherm maken lukt niet.'
  as_builder "$new" npm prune --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error --no-progress || stop_with 'Opruimen lukt niet.'
  cd /
  # what runs as root comes straight from the download, not from the build
  rm -rf "$new/pi"
  cp -r "$work/pi" "$new/pi"
  chown -hR root:root "$new"
  chmod -R go-w "$new"
  rm -rf "${ROOT:?}/versions/$sha"
  mv "$new" "$ROOT/versions/$sha"
  # a power cut from here on must not find half a version
  sync

  if [ -n "$first" ]; then
    use "$ROOT/versions/$sha"
    say done
    return
  fi

  install -d -m 700 "$BACKUPS"
  (umask 077; tar -czf "$BACKUPS/before-$(date +%Y%m%d-%H%M%S).tar.gz" -C "$DATA" . || [ $? -eq 1 ]) || stop_with 'Een kopie van je gegevens maken lukt niet.'
  find "$BACKUPS" -name 'before-*.tar.gz' | sort -r | tail -n +3 | xargs -r rm -f

  switched=1
  use "$ROOT/versions/$sha"
  systemctl restart wattf || true
  works || stop_with 'De nieuwe versie startte niet. De vorige staat er weer op.'
  switched=''
  say done
  # keeps the one before, for the way back
  local dir
  for dir in "$ROOT"/versions/*; do [ "$dir" = "$ROOT/versions/$sha" ] || [ "$dir" = "$old" ] || rm -rf "$dir"; done
  for dir in "$ROOT"/node/*; do [ "$dir" = "$ROOT/node/$node" ] || [ "$dir" = "$(readlink -f "$old/node")" ] || rm -rf "$dir"; done
}

main "$@"; exit
