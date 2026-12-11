# BüroKlar — Roadmap Sicherheit und Skalierung

Reihenfolge nach Risiko. Jede Phase endet mit einem Abnahmekriterium.

## Phase 0 — erledigt (Code, ohne Server)

RLS aktiv, Rollen, Audit-Log, Idempotenz, Express 5 mit Error-Handler, Rate Limits in Redis, Pagination, Soft-Delete, atomare Rechnungsnummern, Backup-Container, Dependabot, CodeQL, Gitleaks, Trivy.
**Abnahme:** CI grün, `package-lock.json` eingecheckt.

## Phase 1 — vor dem ersten echten Kunden (braucht Server und Domain)

1. **Frontend an die API anschließen.** Anmeldung, Belege, Rechnungen, Mitarbeiter über `fetch`. Der `localStorage` bleibt nur als Cache.
2. **Registrierung mit Einladung.** Rolle und Mandant kommen aus der Einladung, nicht aus dem Formular. E-Mail-Bestätigung, Passwort-Reset.
3. **Sitzungen:** Refresh-Token pro Gerät mit Rotation und Wiederverwendungserkennung, im `HttpOnly`-Cookie (`SameSite=Strict`), dazu CSRF-Schutz. MFA für Inhaber und Steuerberater.
4. **Steuerberater-Zugriff** schreibgeschützt über `stb_assignments` mit `X-Tenant-Id`, Prüfung per `assertTenantAccess`.
5. **Migrationen** mit `node-pg-migrate` (mit `down`-Schritten), Image-Tags pro Release, Rollback-Skript.
6. **Betrieb:** Domain, Let's Encrypt, Offsite-Backup mit WAL-Archivierung, Restore-Test, Sentry und Alarm, Budgetalarm beim Hoster, Secrets nicht im Repo-Ordner.
7. **Originalbelege** verschlüsselt ablegen (GoBD).
8. **Tests:** Integrationstests gegen echte Postgres-Instanz, besonders „Mandant A sieht nie Mandant B“ und „Steuerberater sieht nur Zugewiesene“.

**Abnahme:** Penetrationstest light (OWASP ASVS Level 2 Checkliste), Restore aus Backup erfolgreich geübt.

## Phase 2 — bis 10.000 Nutzer

- **Hintergrundjobs** (BullMQ auf Redis): überfällige Rechnungen, Erinnerungen, Aufbewahrungsfristen, Berichte.
- **Live-Daten** per Server-Sent Events, **Webhooks** mit Signatur, Zeitfenster und Idempotenz.
- **PgBouncer**, 2+ API-Instanzen, getrennte Redis-Instanzen für Sitzungen und Cache.
- **Schlüsselring** für JWT (`kid`), Rotation ohne Abmeldung aller Nutzer. Hash-Kette im Audit-Log.
- **Lasttests** (k6) mit Zielwerten, `pg_stat_statements` gegen langsame Abfragen, Blue-Green-Deployment mit automatischem Rollback.

**Abnahme:** Lasttest mit dem Dreifachen der erwarteten Spitzenlast bleibt innerhalb der Zielwerte.

## Phase 3 — 100.000+ Nutzer

- Partitionierung (`audit_log`, `security_log`, `receipts`), Read-Replicas für Berichte.
- Automatisches Skalieren, WAF und CDN, Notfallplan mit Zielzeiten und Backup in zweiter Region.
- Externer Penetrationstest, DSGVO-Löschkonzept abgestimmt mit GoBD-Fristen, ISO-27001-Vorbereitung.

**Abnahme:** Notfallübung (Ausfall der Datenbank) in der Zielzeit bestanden.
