#!/bin/sh
set -eu

RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"

while true; do
  if /bin/sh /scripts/backup.sh /backups; then
    find /backups -name 'bueroklar-*.dump.enc' -mtime +"$RETENTION_DAYS" -delete
  else
    echo "Backup fehlgeschlagen" >&2
  fi
  sleep 86400
done
