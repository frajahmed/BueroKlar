# BüroKlar — Projektstand & Plan

Letzte Aktualisierung: 2026-12-29. Diese Datei ist die zentrale Übersicht: Was ist
BüroKlar, welche Regeln gelten, was ist erledigt, was ist geplant, was kommt als Nächstes.
In einem neuen Chat zuerst diese Datei lesen.

---

## 1. Was ist BüroKlar

Buchhaltungs-App für deutsche Freiberufler und KMU (DE/AT/CH), mit Rollen für Inhaber,
Buchhalter, Mitarbeiter und Steuerberater. Ziel: sicher und stabil von 1.000 über 10.000
und 100.000 bis 1 Mio+ Nutzer.

**Stack:** Frontend ohne Build (ES-Module, `index.html`). Backend Node 22 / Express 5,
PostgreSQL 16, Redis, Nginx, Docker Compose.
**Repo:** github.com/frajahmed/bueroklar (Branch `main`).

---

## 2. Arbeitsregeln (immer einhalten)

**Kommentare**
- Selbsterklärender Code durch klare Namen statt Kommentaren.
- Keine Kommentare, die beschreiben, was der Code tut.
- Keine Änderungs-Kommentare (Added, Fixed, Updated…) — das gehört in die Commit-Message.
- Kein JSDoc auf private oder offensichtliche Funktionen.
- Nur kommentieren, wenn das Warum nicht offensichtlich ist (Geschäftsregel, Workaround,
  Sicherheits- oder Performance-Abwägung). Max. 1–2 Zeilen. Wie von einem Menschen, nicht KI.

**Design System immer mitpflegen**
- Bei jeder neuen Funktion oder Änderung das Design-System-Artifact aktualisieren:
  https://claude.ai/artifact/RiMPcmhdhX6pmUxSVxzEZD

**Sicherheitsgrundsätze (nie verletzen)**
- Vollständige Mandantentrennung: kein Kunde sieht Daten eines anderen. Jede DB-Abfrage
  über `withTenant()` (RLS aktiv, Rolle `bk_app` ohne Owner-Rechte). Jede Änderung schreibt
  `recordAudit()`.
- Steuerberater sehen nur explizit zugewiesene Mandanten (`stb_assignments`).
- Jeder POST bekommt die `idempotency`-Middleware, jede Route eine `requireRole`-Prüfung.
- Nie physisch löschen (GoBD): stornieren / archivieren (`deleted_at`).
- Fehler nach außen nur generisch + Request-ID, nie Felddetails. Login-Fehler nie feldgenau.
- Parametrisierte Queries, Zod-Validierung, Dateityp per Signatur.

**Commits**
- Nachricht endet mit:
  `Co-Authored-By: Claude <noreply@anthropic.com>` und der `Claude-Session`-Zeile.

---

## 3. Erledigt

**App-Grundgerüst & Daten**
- Frontend-App mit Views (Dashboard, Rechnungen, Belege, Mitarbeiter, Lohn, Kasse,
  Verträge, Rollen), 6 Sprachen (de/en/ar/tr/it/ru), RTL für Arabisch.
- Mandantentrennung im Browser über localStorage-Präfix `bk_{tenantId}_`.

**Backend-API (Express 5)**
- Routen: auth, invoices, receipts, employees (+ payrolls), users.
- RLS in PostgreSQL aktiv (Rolle `bk_app`, `FORCE ROW LEVEL SECURITY`, `withTenant()`).
- Rollen pro Router (`requireRole`), Audit-Log (nur anhängen), Idempotency-Key auf POST.
- Auth: bcrypt 12, Sperre nach 5 Fehlversuchen, Timing-Schutz, JWT mit Algorithmus/
  Issuer/Audience/Typ geprüft; Passwortwechsel beendet Sitzungen.
- Zentraler Error-Handler (nur Request-ID nach außen), Rate Limits in Redis, Pagination,
  Health live/ready, Graceful Shutdown, atomare Rechnungsnummern.

**Sicherheit & Betrieb**
- HTTPS/HSTS, Permissions-Policy, CSP (Nginx). XSS-Schutz in den Views (sanitize).
- Security-Logging (`security_log`), Least Privilege (App-Rolle ohne DELETE).
- Backup-Container (verschlüsselt + Leseprüfung), Restore-Skript.
- CI: Lint, npm audit, Tests gegen Postgres/Redis, Docker-Build. Security-Scans:
  Dependabot, CodeQL, Gitleaks, Trivy.

**Beleg-Scanner (lokal, ohne externe KI)**
- Foto per Kamera oder Upload → Tesseract.js lokal → Regel-Parser → Prüfen → Speichern.
- Dateityp per Magic Bytes (`fileGuard.js`), Parser gegen DoS gekappt. Tests vorhanden.
- KI-Sicherheits-Design für eine spätere KI-Funktion: `docs/KI-SICHERHEIT.md`.

**Frontend ↔ API (zuletzt)**
- `js/api.js`: Token-Handling, automatischer Refresh bei 401, ApiError. 7 Unit-Tests.
- `js/DataService.js`: Laden/Anlegen über die API, Mapping Server↔View, localStorage als Cache.
- Login, Registrierung, Logout, Sitzungswiederherstellung über die API.
- Rechnung, Beleg (Upload + Scanner), Mitarbeiter werden über die API angelegt.
- Generische Login-Fehlermeldung in allen 6 Sprachen (keine User-Enumeration).

---

## 4. Offener Blocker (zuerst)

- **`api/package-lock.json` fehlt** — ohne sie startet Backend/CI/Docker nicht. Einmal lokal:
  `docker run --rm -v "$PWD/api:/app" -w /app node:22-alpine npm install --package-lock-only`
  danach committen.
- **End-to-End-Test** gegen laufendes Backend steht aus (hier nicht testbar, nur Unit-Tests).

---

## 5. Ausgewählt & geplant (Phase 1 — vor dem ersten echten Kunden)

Reihenfolge nach Risiko. Details in `docs/ROADMAP.md`.

- [ ] **Steuerberater-Zugriff über die API** (`stb_assignments`) — *nächster Schritt*
- [ ] Registrierung mit Einladung statt frei wählbarer Rolle; E-Mail-Bestätigung; Passwort-Reset
- [ ] Sitzung im HttpOnly-Cookie + CSRF (statt Refresh-Token im localStorage); MFA
- [ ] Migrationen mit Rollback (statt nur `init.sql`)
- [ ] Originalbeleg verschlüsselt speichern (GoBD)
- [ ] Kasse an die API anschließen (eigenes Einnahmen-Modell)
- [ ] Output-Encoding-Prüfung in der CI
- [ ] Integrationstests: „Mandant A sieht nie B", „STB nur Zugewiesene"
- [ ] Nur Server/du: Domain + Let's Encrypt, Offsite-Backup, Sentry + Alarm, Budgetalarm, Secrets-Verwaltung

**Separat (Marketing, nicht die App):**
- [ ] Landing-Page mit SEO/AEO/GEO: `robots.txt`, `sitemap.xml`, `llms.txt`, `schema.org`, FAQ

---

## 6. Kommt später (Skalierung)

- **Phase 2 (bis 10k):** Hintergrundjobs (BullMQ), Live-Daten (SSE), Webhooks (signiert),
  PgBouncer, Schlüsselring (`kid`), Hash-Kette im Audit-Log, Lasttests.
- **Phase 3/4 (100k–1 Mio+):** Partitionierung, Read-Replicas, Sharding nach `tenant_id`,
  zweite Region, WAF/CDN, Notfallplan.

---

## 7. Wichtige Dateien

- `index.html` — App-Einstieg, Styles, Bootstrap.
- `js/App.js` — Routing, Rollen, Auth-Fluss. `js/State.js` — Zustand + localStorage-Cache.
- `js/api.js`, `js/DataService.js`, `js/config.js` — API-Anbindung.
- `js/scanner/` — `ocr.js`, `receiptParser.js`, `fileGuard.js`. `js/views/` — die Ansichten.
- `api/` — Backend (`server.js`, `routes/`, `middleware/`, `lib/`, `db/init.sql`).
- `tests/` — Unit-Tests (Node test runner). `scripts/` — Backup/Restore, OCR-Vendoring.
- `docs/` — `ANALYSE.md`, `ROADMAP.md`, `ARCHITECTURE.md`, `KI-SICHERHEIT.md`.
- Design System (Artifact): https://claude.ai/artifact/RiMPcmhdhX6pmUxSVxzEZD

---

## 8. Befehle

- Tests: `node --test tests/*.test.js`
- Backend lokal: `docker compose up` (vorher `.env` aus `.env.example`, inkl.
  `APP_DB_PASSWORD`, `BACKUP_PASSPHRASE`). Dev-Seed: zusätzlich `docker-compose.dev.yml`.
