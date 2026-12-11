# BüroKlar

Buchhaltungs-App für Freiberufler und KMU in Deutschland. Das Frontend nutzt ES-Module und benötigt keinen Build-Schritt.

## Lokale Entwicklung

1. Kopiere `.env.example` nach `.env` und setze eigene Werte für `DB_PASSWORD`, `APP_DB_PASSWORD`, `REDIS_PASSWORD`, `JWT_SECRET` und `BACKUP_PASSPHRASE`.
2. Starte die lokale Docker-Compose-Konfiguration.

   ```bash
   docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build -d
   ```

3. Öffne [BüroKlar](http://localhost:8080) und lege ein Testkonto an. Der Entwicklungsproxy ist an die lokale Loopback-Adresse gebunden. Die Compose-Produktionskonfiguration benötigt TLS-Zertifikate im Verzeichnis `nginx/ssl` und eine passende `CORS_ORIGIN`.

PostgreSQL führt `api/db/init.sql` nur bei einem leeren Datenvolume aus. Für eine vorhandene Phase-0-Datenbank ergänzt `api/db/001_employee_employment_type.sql` die Beschäftigungsart. Führe das SQL als Datenbank-Owner aus. Sichere vorhandene Daten vor einem vollständigen Neuaufsetzen.

Für OCR auf dem Gerät stellt `scripts/vendor-ocr.sh` die Dateien unter `vendor/tesseract` bereit. Beim Speichern sendet das Frontend die geprüften Text- und Betragsfelder an die API. Das Belegbild bleibt auf dem Gerät.

## Datenspeicherung und Rollen

PostgreSQL ist die Datenquelle für Nutzerkonten, Belege, Rechnungen und Mitarbeiter. Fach- und Sitzungsdaten werden im Browser nur für die aktive Sitzung gehalten. Die Spracheinstellung wird lokal gespeichert. Frühere Browserdaten bleiben im jeweiligen Browserprofil und werden durch die API-Anbindung nicht importiert.

| Rolle | Zugriff im angebundenen Frontend |
| --- | --- |
| Inhaber | Dashboard, Belege, Rechnungen und Mitarbeiter |
| Buchhalter | Dashboard, Belege und Rechnungen |
| Mitarbeiter | Belege |
| Steuerberater | Portal ohne Fachdateneinsicht |

Kasse, Verträge und Lohnvorschau sind in dieser Ausbaustufe Vorschauen. Originalbelegarchivierung und fachlicher Zugriff für zugewiesene Steuerberater stehen auf der [Roadmap](docs/ROADMAP.md).

## Tests

```bash
node --test tests/*.test.js
cd api
npm ci
npm test
```

Die CI führt den API-Integrationstest zusätzlich mit PostgreSQL 16, Redis und der Datenbankrolle `bk_app` aus.

## Lizenz

Proprietär – alle Rechte vorbehalten © BüroKlar
