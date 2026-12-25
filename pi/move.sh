#!/bin/bash
# Runs on the Mac: puts WattF on the Raspberry Pi, with the readings and logins of this Mac. Steps: docs/raspberry-pi.md
#   bash move.sh [folder "data", or a backup made on the screen]
# Works with the old bash of macOS.
set -euo pipefail

REPO=95gmnmg668-creator/WattF
MAIN=https://raw.githubusercontent.com/$REPO/main/pi/install.sh
work=$(mktemp -d /tmp/wattf.XXXXXX)
ssh_to=''
data='' moved=''

over() { ssh -o ControlMaster=auto -o ControlPath="$work/ssh" -o ControlPersist=900 -o StrictHostKeyChecking=accept-new -o ConnectTimeout=15 -o ServerAliveInterval=20 "$@"; }
finish() {
  [ -z "$ssh_to" ] || over -O exit "$ssh_to" 2> /dev/null || true
  rm -rf "$work"
}
trap finish EXIT
no() { echo; echo "Niet gelukt: $1"; exit 1; }

given=${1-}
if [ -z "$given" ]; then
  for folder in "$PWD/data" "$HOME/Downloads/WattF-main/data" "$PWD/data-verhuisd" "$HOME/Downloads/WattF-main/data-verhuisd"; do
    [ -f "$folder/meter/meter.json" ] && { given=$folder; break; }
  done
fi
if [ -z "$given" ]; then
  printf 'Op deze Mac staan geen gegevens van WattF. Opnieuw beginnen? Typ ja: '
  read -r answer
  [ "$answer" = ja ] || no 'sleep de map data achter de opdracht en probeer het nog eens.'
elif [ -d "$given" ]; then
  data=${given%/}
  [ -f "$data/meter/meter.json" ] || no 'in deze map staan geen gegevens van WattF.'
  echo "Gegevens gevonden in $data"
elif [ ! -f "$given" ]; then
  no "$given bestaat niet."
fi

# two computers with one login throw each other out
while curl -s -o /dev/null --max-time 3 http://localhost:4780/; do
  printf 'WattF draait nog op deze Mac. Stop het in het andere venster met Control en C, en druk dan hier op Enter. '
  read -r _
done

printf 'Gebruikersnaam op de Raspberry Pi, of Enter voor pi: '
read -r user
printf 'Naam van de Raspberry Pi, of Enter voor wattf: '
read -r name
name=${name:-wattf}
case $name in *.*) ;; *) name=$name.local ;; esac
ssh_to="${user:-pi}@$name"
echo 'Je typt nu het wachtwoord van de Raspberry Pi. Je ziet niet wat je typt.'
# asks the password once; everything after this uses the same connection
over "$ssh_to" 'mkdir -p -m 700 .wattf-move' || no "$name is niet bereikbaar, of het wachtwoord klopt niet. Staat hij een paar minuten aan, op dezelfde wifi?"

if [ -n "$data" ]; then
  # without the devices that were let in: they know this Mac, not the Raspberry Pi
  COPYFILE_DISABLE=1 tar --format ustar -czf "$work/data.tar.gz" --exclude .DS_Store --exclude access.json -C "$data" .
elif [ -n "$given" ]; then
  cp "$given" "$work/data.tar.gz"
fi
with=''
if [ -f "$work/data.tar.gz" ]; then
  over "$ssh_to" 'umask 077; cat > .wattf-move/data.tar.gz' < "$work/data.tar.gz" || no 'de gegevens oversturen lukt niet.'
  with='$HOME/.wattf-move/data.tar.gz'
fi

# out of the way before the Raspberry Pi starts, so this Mac can never use the same logins again
if [ -n "$data" ] && [ "$(basename "$data")" = data ]; then
  [ ! -e "$data-verhuisd" ] || no "er staat al een map $data-verhuisd. Geef die eerst een andere naam."
  mv "$data" "$data-verhuisd"
  moved=1
fi
echo 'Vraagt de Raspberry Pi nog een keer om een wachtwoord, dan is het hetzelfde.'
code=0
# shellcheck disable=SC2029 # filled in here on purpose
over -t "$ssh_to" "if curl -fsSL -o .wattf-move/install.sh $MAIN; then sudo bash .wattf-move/install.sh $with; else echo 'Niet gelukt: de Raspberry Pi kan GitHub niet bereiken.'; false; fi; code=\$?; rm -rf .wattf-move; exit \$code" || code=$?

case $code in
  0) echo; echo 'Klaar. WattF draait nu op de Raspberry Pi. Je Mac mag uit.' ;;
  3) ;;
  255) echo; echo 'De verbinding viel weg. Start deze opdracht nog een keer, dat kan geen kwaad.' ;;
  *) [ -z "$moved" ] || { mv "$data-verhuisd" "$data"; echo 'Je gegevens staan nog gewoon op deze Mac.'; } ;;
esac
[ -z "$moved" ] || [ ! -d "$data-verhuisd" ] || echo "Start WattF niet meer op deze Mac. Werkt alles een paar dagen, gooi dan $data-verhuisd weg."
exit $code
