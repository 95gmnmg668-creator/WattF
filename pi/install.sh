#!/bin/bash
# Puts WattF on a Raspberry Pi. move.sh on the Mac starts it; it can run again without harm.
#   sudo bash install.sh [data.tar.gz]    with the data of the Mac, or a backup made on the screen
# Ends with 0 when WattF runs, 3 when it was started but does not answer, and anything else when nothing was started.
set -euo pipefail

DATA=/var/lib/wattf
REPO=95gmnmg668-creator/WattF
given=${1-}

no() { echo; echo "Niet gelukt: $1"; exit 1; }

[ "$(id -u)" = 0 ] || no 'start dit met sudo.'
[ "$(uname -m)" = aarch64 ] || [ -n "${WATTF_ANY_COMPUTER-}" ] || no 'dit is geen 64-bits Raspberry Pi OS. Kies in Raspberry Pi Imager Raspberry Pi OS Lite (64-bit).'

echo 'WattF installeren. Dit duurt een paar minuten.'
export DEBIAN_FRONTEND=noninteractive
for tool in curl tar xz flock runuser; do command -v $tool > /dev/null || { apt-get update -qq; apt-get install -y -qq curl tar xz-utils util-linux > /dev/null; break; }; done
id wattf > /dev/null 2>&1 || useradd --system --user-group --home-dir "$DATA" --no-create-home --shell /usr/sbin/nologin wattf
id wattf-build > /dev/null 2>&1 || useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin wattf-build
install -d -m 700 -o wattf -g wattf "$DATA"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
if [ ! -L /opt/wattf/current ]; then
  sha=$(curl -fsSL --retry 3 -H 'Accept: application/vnd.github.sha' "https://api.github.com/repos/$REPO/commits/main") || no 'GitHub antwoordt niet. Heeft de Raspberry Pi internet?'
  curl -fsSL --retry 3 -o "$work/update.sh" "https://raw.githubusercontent.com/$REPO/$sha/pi/update.sh" || no 'downloaden lukt niet.'
  bash "$work/update.sh" --first "$sha" || no 'WattF plaatsen lukt niet.'
fi

# never over data that is already here: the logins in it may be newer
if [ -n "$given" ] && [ -e "$DATA/meter/meter.json" ]; then
  echo 'Op de Raspberry Pi staan al gegevens. Die blijven, er is niets overheen gezet.'
elif [ -n "$given" ]; then
  mkdir "$work/data"
  tar -xzf "$given" -C "$work/data" --no-same-owner --no-same-permissions || no 'de gegevens uitpakken lukt niet.'
  [ -f "$work/data/meter/meter.json" ] || no 'in de gegevens staat geen P1-meter.'
  for part in meter lampen; do
    [ -d "$work/data/$part" ] || continue
    [ -z "$(find "$work/data/$part" ! -type f ! -type d)" ] || no 'in de gegevens zit iets onverwachts.'
    rm -rf "${DATA:?}/$part.new"
    cp -r "$work/data/$part" "$DATA/$part.new"
  done
  chown -R wattf: "$DATA"
  chmod -R u=rwX,go= "$DATA"
  # the meter last: it says that the data is complete
  if [ -d "$DATA/lampen.new" ]; then rm -rf "$DATA/lampen"; mv "$DATA/lampen.new" "$DATA/lampen"; fi
  rm -rf "$DATA/meter"
  mv "$DATA/meter.new" "$DATA/meter"
  sync
  echo 'Je gegevens staan erop.'
fi
[ -e "$DATA/meter/meter.json" ] || wattf adres || no 'zonder P1-meter kan WattF niet starten.'

systemctl enable -q wattf wattf-update.path
systemctl start wattf-update.path
systemctl restart --no-block wattf
echo 'WattF start.'
wattf wacht || { echo 'WattF staat erop maar antwoordt nog niet. Typ straks: wattf log'; exit 3; }
wattf
