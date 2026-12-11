#!/bin/sh
# Läuft einmalig nach init.sql. Das Passwort der App-Rolle kommt aus der Umgebung, nicht aus dem Repo.
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v app_password="$APP_DB_PASSWORD" <<'SQL'
ALTER ROLE bk_app PASSWORD :'app_password';
SQL
