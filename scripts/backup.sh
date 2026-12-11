#!/bin/sh
# Verschlüsselter Dump der gesamten Datenbank. Aufruf: backup.sh [Zielordner]
set -eu

TARGET_DIR="${1:-/backups}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$TARGET_DIR/bueroklar-$STAMP.dump.enc"

mkdir -p "$TARGET_DIR"
pg_dump --format=custom --no-owner \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:BACKUP_PASSPHRASE \
  > "$FILE.partial"

# Ein Backup zählt erst, wenn es sich wieder entschlüsseln und als Archiv lesen lässt.
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE -in "$FILE.partial" \
  | pg_restore --list > /dev/null

mv "$FILE.partial" "$FILE"
echo "Backup geschrieben: $FILE"
