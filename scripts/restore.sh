#!/bin/sh
# Spielt ein Backup in eine NEUE Datenbank ein. Aufruf: restore.sh <backup.dump.enc> <neue_db>
# Nie direkt in die Produktivdatenbank einspielen. Erst prüfen, dann umschalten.
set -eu

BACKUP_FILE="$1"
NEW_DB="$2"

createdb "$NEW_DB"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE -in "$BACKUP_FILE" \
  | pg_restore --no-owner --dbname "$NEW_DB"
echo "Wiederhergestellt in Datenbank: $NEW_DB"
