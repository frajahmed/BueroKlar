# BüroKlar — Software-Architektur

## Überblick

```
Browser (ES-Module, kein Build)            Server (Docker Compose)
┌──────────────────────────────┐           ┌───────────────────────────────────┐
│ Views → App → State          │  HTTPS    │ Nginx  (TLS, CSP, Rate Limit)     │
│ Scanner: Kamera → OCR → Parser│ ───────▶ │   └─▶ Express API (Auth, Zod)     │
│ localStorage: bk_{tenant}_…  │           │         ├─▶ PostgreSQL (RLS)      │
└──────────────────────────────┘           │         └─▶ Redis (Sessions)      │
                                           └───────────────────────────────────┘
```

| Schicht | Verantwortung | Ort |
|---|---|---|
| Views | Darstellung, Eingaben | `js/views/` |
| App / State | Routing, Rollen, Mandanten-Speicher | `js/App.js`, `js/State.js` |
| Scanner | Beleg erfassen und auslesen, lokal | `js/scanner/` |
| API | Authentifizierung, Validierung, Geschäftslogik | `api/routes/`, `api/middleware/` |
| Datenbank | Persistenz, Mandantentrennung per RLS | `api/db/init.sql` |
| Nginx | TLS, Security-Header, Rate Limiting | `nginx/nginx.conf` |

## Mandantentrennung

Drei unabhängige Schichten, jede für sich ausreichend:

1. **Browser:** localStorage-Schlüssel tragen das Präfix `bk_{tenantId}_`.
2. **API:** `requireTenant` prüft jede Anfrage, jede Query filtert auf `tenant_id`. Verstöße landen als `tenant_violation` im `security_log`.
3. **Datenbank:** PostgreSQL Row Level Security. Die API verbindet sich als Rolle `bk_app` (kein Owner, kein Superuser), `FORCE ROW LEVEL SECURITY` ist gesetzt, und `withTenant()` setzt `app.current_tenant` pro Transaktion. Fehlt die Einstellung, sieht die Session keine Zeilen.

Steuerberater sehen nur Mandanten aus `stb_assignments`. Ohne Eintrag ist ein Mandant unsichtbar. Zuweisen darf nur der Inhaber des Mandanten.

## Beleg-Scanner (lokal, ohne externe KI)

Beleg-Fotos sind Finanzdaten. Deshalb verlassen sie das Gerät nicht: keine Cloud-API, kein Drittanbieter, kein Auftragsverarbeitungsvertrag nötig.

```
Kamera / Datei
   │  getUserMedia (nur HTTPS, Permissions-Policy camera=(self))
   ▼
prepareImage      Graustufen, max. 2000 px              js/scanner/ocr.js
   ▼
Tesseract.js      Web Worker, Modell „deu“, WASM        js/scanner/ocr.js
   ▼
parseReceiptText  Regeln für deutsche Belege            js/scanner/receiptParser.js
   ▼
Formular          Nutzer prüft und korrigiert alles     js/views/ScanReceiptView.js
   ▼
State.push        erst nach Bestätigung gespeichert (Mandanten-Präfix)
```

**Entscheidungen**

- **Regelbasierter Parser statt KI:** Summe aus Zeilen mit Schlüsselwörtern (Summe, Gesamt, Zu zahlen), MwSt-Satz nur 0/7/19 aus Steuerzeilen, bei Mischsätzen gewinnt die größte Bemessungsgrundlage, Datum nur plausibel und nicht in der Zukunft, Kategorie per Schlüsselwort. Der Parser ist eine reine Funktion und durch `tests/receiptParser.test.js` abgedeckt.
- **Ehrliche Sicherheit:** Der Parser meldet `high`, `medium` oder `low`. Gespeichert wird nie automatisch.
- **Self-hosted:** Die CSP erlaubt nur `'self'`. Die OCR-Dateien liegen in `vendor/tesseract/` (`scripts/vendor-ocr.sh`). Neu in der CSP: `'wasm-unsafe-eval'`, `worker-src 'self'`, `blob:` für Bildvorschauen.
- **Ausbaustufe:** Ein OCR-Container (PaddleOCR) im Docker-Compose-Netz für bessere Erkennung. Die Bilder blieben auf dem eigenen Server.

**Offen**

- GoBD verlangt die Aufbewahrung des Originalbelegs. Aktuell wird nur der Datensatz gespeichert. Das Bild gehört verschlüsselt (AES-256-GCM) abgelegt, `receipts.file_path` ist dafür vorgesehen.
- Texte im Scanner sind noch nicht über `tr()` übersetzt.

## Backend

- **Zustandslos:** Sitzungen, Rate Limits und Idempotenz liegen in Redis, nicht im Prozess. Dadurch lassen sich mehrere API-Instanzen betreiben.
- **Anfrage:** Nginx (`X-Request-Id`) → Rate Limit → `requireAuth` → Nutzer-Limit → `requireTenant` → `requireRole` → Router → `withTenant` (Transaktion mit RLS) → `recordAudit`.
- **Fehler:** Ein zentraler Handler loggt Details mit Request-ID (optional Sentry) und gibt nach außen nur die ID zurück.
- **Unveränderbarkeit:** Die App-Rolle hat kein DELETE. Belege und Mitarbeiter werden über `deleted_at` archiviert, jede Änderung steht im `audit_log`.
- **Betrieb:** `/api/health/live` für den Prozess, `/api/health/ready` für Datenbank und Redis, sauberes Beenden bei SIGTERM, Backup-Container mit Leseprüfung.

Details zu offenen Punkten: `docs/ANALYSE.md`, Reihenfolge: `docs/ROADMAP.md`.
