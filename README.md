# BüroKlar

**Buchhaltungssoftware für Freiberufler & KMU in Deutschland**

EÜR, Rechnungen, Belege, Lohnabrechnung, XRechnung, GoBD-konform.

## Projektstruktur

```
index.html          Einstiegspunkt (ES-Module, kein Build-Schritt nötig)
i18n/
  translations.js   Übersetzungen (DE, EN, FR, AR, TR, UK)
js/
  App.js            Haupt-Controller: Auth, Navigation, Routing
  I18n.js           Sprachhelfer
  State.js          State-Management mit Tenant-Isolation (bk_{tenantId}_{key})
  components/       Modal, Toast
  models/           Invoice, Employee, Contract
  views/            Dashboard, Rechnungen, Belege, Mitarbeiter, Lohn, Kasse,
                    Verträge, Steuerberater, Integrationen, Rollen
```

## Lokale Entwicklung

Kein Build-Schritt — einfach `index.html` über einen lokalen Webserver öffnen:

```bash
# Python
python -m http.server 8080

# Node
npx serve .
```

Dann: http://localhost:8080

## Datenisolation

Alle Mandanten-Daten werden unter `bk_{tenantId}_{key}` im localStorage gespeichert.  
Jeder Nutzer erhält beim Registrieren eine eindeutige `tenantId`.  
Ein Nutzer sieht ausschließlich seine eigenen Daten — vollständige Trennung ohne Backend.

## Rollen & Berechtigungen

| Rolle        | Zugriff                                              |
|--------------|------------------------------------------------------|
| Inhaber      | Alle Bereiche                                        |
| Mitarbeiter  | Dashboard, Belege, Kasse                             |
| Buchhalter   | Rechnungen, Belege, Berichte                         |
| Steuerberater| Nur zugewiesene Mandanten (StB-Ansicht)              |

## Compliance

- **GoBD**: Revisionssichere Archivierung, Unveränderbarkeit, Nachvollziehbarkeit
- **XRechnung / ZUGFeRD**: Pflicht-E-Rechnungsformate seit 01.01.2025
- **DSGVO**: Lokale Datenspeicherung, keine Drittanbieter ohne Einwilligung
- **UStVA**: Automatische Berechnung (Zahllast = USt − Vorsteuer)

## Lizenz

Proprietär – alle Rechte vorbehalten © BüroKlar
