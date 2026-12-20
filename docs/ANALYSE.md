# BüroKlar — Sicherheits- und Stabilitätsanalyse

Stand: 11.12.2026. Grundlage ist der Code im Repository, nicht die Absicht dahinter.
Ziel: 1.000, dann 10.000, dann 100.000 und mehr Nutzer, sicher und stabil.

## Wichtigste Funde

1. **Das Frontend ist nicht mit der API verbunden.** Konten, Anmeldung und Daten liegen im `localStorage` (`bk_users`, `bk_session`). Alle Server-Schutzmaßnahmen wirken erst, wenn das Frontend die API nutzt. Das ist die größte Lücke (Phase 1).
2. **Die Mandantentrennung in der Datenbank war nie aktiv.** Die RLS-Policies existierten, aber die API setzte `app.current_tenant` nie, und der Tabellen-Owner umgeht RLS. Jetzt: eigene App-Rolle `bk_app`, `FORCE ROW LEVEL SECURITY`, `withTenant()` pro Transaktion.
3. **Fehler in `async`-Handlern wurden von Express 4 nicht abgefangen.** Ein Datenbankfehler ließ die Anfrage hängen oder beendete den Prozess. Jetzt Express 5 mit zentralem Error-Handler.
4. **`z.enum([0, 7, 19])` akzeptiert keine Zahlen.** Das Anlegen von Rechnungen und Belegen schlug immer mit 400 fehl.
5. **Rechnungsnummern per `COUNT(*) + 1`** vergeben bei gleichzeitigen Anfragen doppelte Nummern. GoBD verlangt lückenlose, eindeutige Nummern.
6. **Weitere Fehler:** `PATCH /receipts` schrieb camelCase-Spalten und rechnete `net` nicht neu; `GET /users` prüfte eine Rolle `admin`, die es nicht gibt; `REDIS_URL` ohne Passwort bei Redis mit Passwort; der Demo-Nutzer aus `seed.sql` wäre in Produktion mitgelaufen; Redis mit `allkeys-lru` hätte Sitzungen verdrängt; Contracts- und Kasse-View gaben Nutzerdaten ungeescaped aus.

## Bewertung der 22 Punkte

Status: **erledigt**, **teilweise**, **offen** (mit Phase aus `docs/ROADMAP.md`).

| Punkt | Befund | Status |
|---|---|---|
| Race Condition | Rechnungsnummer jetzt per Zähler-Tabelle in der Transaktion plus `UNIQUE(tenant_id, nr)`. Statuswechsel mit `FOR UPDATE`. Offen: Refresh-Token-Rotation. | teilweise (P1) |
| N+1 Queries | Keine gefunden. Das echte Risiko waren unbegrenzte Listen (`SELECT *` ohne Limit). Pagination mit Obergrenze 200 ist drin. | erledigt, Überwachung P2 |
| Error Tracking | Strukturierte Fehlerlogs mit Request-ID. Sentry schaltet sich per `SENTRY_DSN` zu. Alarmierung fehlt. | teilweise (P1) |
| Rate Limits | In Redis statt im Speicher: global, pro Nutzer, Login, Refresh. Offen: Login-Schlüssel IP plus E-Mail, WAF. | teilweise (P1, P3) |
| Background Jobs | Keine. Gebraucht für überfällige Rechnungen, Erinnerungen, Aufbewahrung, Berichte. | offen (P2) |
| Spend Alerts | Heute keine variablen Kosten, die externe KI ist entfallen. Beim Hoster ein Budgetalarm setzen. | offen (P1) |
| Rollback | `init.sql` läuft nur beim ersten Start, es gibt keine Migrationen. Datenrollback wird durch Soft-Delete und Audit-Log erleichtert. | offen (P1) |
| Live-Daten | Nicht vorhanden, das Frontend nutzt `localStorage`. Vorschlag: Server-Sent Events über Redis Pub/Sub. | offen (P2) |
| Webhooks | Keine. Anforderungen später: Signatur (HMAC), Zeitfenster gegen Replay, Idempotenz. | offen (P2) |
| Backup | Backup-Container mit Verschlüsselung und Leseprüfung, Restore-Skript. Offen: Kopie außerhalb des Servers, Point-in-Time-Recovery, regelmäßiger Restore-Test. | teilweise (P1) |
| SQL-Injection | Alle Werte parametrisiert. Dynamische Spaltennamen kommen jetzt aus festen Zuordnungstabellen, nicht aus Eingaben. | erledigt |
| Authentication | bcrypt 12, Sperre nach 5 Fehlversuchen, Timing-Schutz, JWT mit festem Algorithmus, Issuer, Audience, Typ. Offen: E-Mail-Bestätigung, Passwort-Reset, MFA, mehrere Geräte, Cookie statt `localStorage`. | teilweise (P1) |
| Authorization | Rollenprüfung pro Router (Inhaber, Buchhalter, Mitarbeiter), RLS aktiv, IDs als UUID geprüft. Offen: Steuerberater-Zugriff über die API; Rolle wird bei der Registrierung noch selbst gewählt (Einladungen). | teilweise (P1) |
| Input Validation | Zod für alle Bodies, UUID-Prüfung für IDs, Pagination geprüft, Body-Limit 100 KB. Geld auf Cent gerundet. | erledigt |
| Output Encoding | 7 Views geschützt. Rest der Views zeigt nur feste Daten. Offen: Prüfung in der CI, langfristig Template-Helfer statt Strings. | teilweise (P1) |
| HTTPS Everywhere | Nginx mit TLS 1.2/1.3, HSTS, Weiterleitung. Domain und Zertifikat fehlen noch. | teilweise (P1) |
| Secret Rotation | Ein statisches `JWT_SECRET`. Gitleaks sucht Geheimnisse im Repo. Offen: Schlüsselring mit `kid`, Secrets-Verwaltung. | offen (P2) |
| Least Privilege | App-Rolle ohne Owner-Rechte und ohne DELETE, Container ohne Root mit `read_only` und `cap_drop`. Offen: eigene Migrations-Rolle, Redis-ACL. | teilweise (P1) |
| Idempotency Key | `Idempotency-Key` für alle POST-Routen: Wiederholung liefert die gespeicherte Antwort, anderer Inhalt wird abgelehnt, parallele Anfrage bekommt 409. | erledigt |
| Audit Logging | `audit_log` nur anhängbar (INSERT und SELECT), Belege und Mitarbeiter per Soft-Delete (GoBD). Offen: Hash-Kette, Lesezugriffe auf Lohn. | teilweise (P2) |
| Dependency Scans | Dependabot, `npm audit`, CodeQL, Gitleaks, Trivy. Voraussetzung: `api/package-lock.json` einchecken. | erledigt |
| Error Hygiene | Zentraler Handler, nach außen nur „Interner Fehler“ plus Request-ID, Postgres-Fehler auf 400/409 abgebildet, Sperre verrät kein Konto mehr. | erledigt |
| Prompt-Injektion (Foto/PDF für KI) | Aktuell keine KI und kein PDF-Import: OCR läuft lokal, der Parser ist regelbasiert, es gibt nichts zu injizieren. Datei-Intake prüft jetzt den Typ per Signatur (`fileGuard.js`), der Parser kappt überlangen Text. Design für eine spätere KI-Funktion steht in `docs/KI-SICHERHEIT.md`. | heute nicht zutreffend, Design bereit |

## Was nicht geprüft werden konnte

- Der Server wurde nicht gestartet: In diesem Workspace gibt es kein Netz, also weder Express, `pg` noch Postgres. Geprüft sind Syntax, alle Importe und die Unit-Tests (16 grün). Die SQL-Änderungen laufen erst im CI-Job `test` gegen Postgres 16.
- `api/package-lock.json` fehlt. `npm ci` im Dockerfile und im CI schlägt ohne Lockfile fehl. Einmal ausführen und committen: `docker run --rm -v "$PWD/api:/app" -w /app node:22-alpine npm install --package-lock-only`.
- Das Bcrypt-Passwort des Demo-Nutzers in `seed.sql` konnte ich nicht verifizieren.

## Skalierung

| Stufe | Engpass | Antwort |
|---|---|---|
| 1.000 | Einzelner Server, Backups | Compose auf einer VM, nächtliches verschlüsseltes Backup mit Kopie außerhalb |
| 10.000 | Datenbankverbindungen, Rechenlast in Berichten | 2+ API-Instanzen (zustandslos dank Redis), PgBouncer im Transaktionsmodus (kompatibel mit `set_config(..., true)`), Worker für Hintergrundjobs, Dateien in Objektspeicher |
| 100.000+ | Tabellengröße, Lesezugriffe | Partitionierung nach `hash(tenant_id)` und Zeit, Read-Replicas, automatisches Skalieren, WAF und CDN, Notfallplan mit Zielzeiten |
| 1 Mio+ | Eine Datenbank und eine Region reichen nicht mehr | Mandanten auf mehrere DB-Cluster verteilen (Sharding nach `tenant_id`), zweite Region mit eigener Datenhaltung, Objektspeicher für Belege mit CDN, Suche und Berichte in ein eigenes Lesesystem auslagern, durchgängige Messung (Tracing) und Fehlerbudgets |
