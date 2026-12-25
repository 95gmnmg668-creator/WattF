#!/bin/bash
# Waits at most five minutes for the time from the internet. Without internet WattF starts with the last known time.
for _ in {1..100}; do
  [ "$(timedatectl show -p NTPSynchronized --value 2>/dev/null)" = yes ] && exit 0
  sleep 3
done
echo 'De klok is nog niet gelijkgezet. WattF start toch.'
