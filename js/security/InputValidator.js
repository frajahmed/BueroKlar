/**
 * InputValidator — zentrale Validierungs- und Sanitierungs-Schicht.
 *
 * Warum parametrisierte Abfragen nicht direkt nötig sind:
 *   BüroKlar nutzt localStorage (kein SQL-Server). SQL-Injection ist deshalb
 *   kein direktes Risiko. Die echte Gefahr ist XSS: Nutzerdaten, die
 *   ungefiltert in innerHTML landen, können JavaScript ausführen.
 *   Diese Klasse zentralisiert Escaping und Validierung für alle Felder.
 *
 *   Für eine künftige Server-Anbindung (REST-API, Supabase, eigene DB):
 *   NIEMALS String-Konkatenation für SQL-Queries verwenden.
 *   Immer parametrisierte Queries oder ORMs nutzen — Beispiele unten.
 */

export const InputValidator = {

  /**
   * HTML-Sonderzeichen escapen — MUSS für alle Nutzerdaten in innerHTML verwendet werden.
   *
   * Falsch (XSS-Lücke):
   *   td.innerHTML = user.name;
   *
   * Richtig:
   *   td.innerHTML = InputValidator.sanitize(user.name);
   *   -- oder besser --
   *   td.textContent = user.name;  (kein HTML nötig → textContent bevorzugen)
   */
  sanitize(value) {
    if (value == null) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#x27;')
      .replace(/\//g, '&#x2F;');
  },

  /**
   * Zahl validieren und bereinigen.
   * Gibt null zurück wenn der Wert kein gültiger, positiver Betrag ist.
   */
  amount(value) {
    const n = parseFloat(String(value).replace(',', '.'));
    if (!isFinite(n) || n < 0) return null;
    return Math.round(n * 100) / 100; // auf 2 Dezimalstellen runden
  },

  /**
   * E-Mail validieren.
   */
  email(value) {
    const trimmed = String(value || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) return null;
    return trimmed;
  },

  /**
   * Freitext: führende/abschließende Leerzeichen entfernen, maximale Länge begrenzen.
   */
  text(value, maxLen = 500) {
    return String(value || '').trim().slice(0, maxLen);
  },

  /**
   * IBAN validieren (Basis-Check: Format und Prüfsumme nach ISO 7064).
   */
  iban(value) {
    const iban = String(value || '').replace(/\s/g, '').toUpperCase();
    if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{4,}$/.test(iban)) return null;
    // Prüfsumme: erste 4 Zeichen ans Ende, dann mod-97
    const rearranged = iban.slice(4) + iban.slice(0, 4);
    const numeric = rearranged.replace(/[A-Z]/g, c => c.charCodeAt(0) - 55);
    let remainder = 0;
    for (const ch of numeric) remainder = (remainder * 10 + parseInt(ch)) % 97;
    return remainder === 1 ? iban : null;
  },

  /**
   * Steuernummer (DE) validieren — vereinfachter Format-Check.
   */
  taxId(value) {
    const clean = String(value || '').replace(/[\s/]/g, '');
    return /^\d{10,13}$/.test(clean) ? clean : null;
  },

  /**
   * Datum validieren und als ISO-String zurückgeben.
   */
  date(value) {
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d.toISOString().split('T')[0];
  },

  /**
   * Vollständiges Objekt validieren gegen ein Schema.
   * Schema: { feldname: 'email' | 'amount' | 'text' | 'iban' | 'date' | 'required' }
   *
   * Gibt { valid: boolean, errors: { feldname: string }, data: {...} } zurück.
   */
  validate(raw, schema) {
    const errors = {};
    const data = {};

    for (const [field, type] of Object.entries(schema)) {
      const val = raw[field];

      if (type === 'required') {
        const cleaned = this.text(val);
        if (!cleaned) errors[field] = 'Pflichtfeld';
        else data[field] = cleaned;
        continue;
      }

      if (val == null || val === '') {
        data[field] = null;
        continue;
      }

      let result;
      switch (type) {
        case 'email':  result = this.email(val);  break;
        case 'amount': result = this.amount(val); break;
        case 'iban':   result = this.iban(val);   break;
        case 'date':   result = this.date(val);   break;
        default:       result = this.text(val);
      }

      if (result === null) errors[field] = `Ungültig (${type})`;
      else data[field] = result;
    }

    return { valid: Object.keys(errors).length === 0, errors, data };
  },
};

/*
 * ── Hinweis für Backend-Anbindung (SQL-Injection verhindern) ─────────────────
 *
 * Wenn BüroKlar später eine SQL-Datenbank (PostgreSQL, SQLite, MySQL) bekommt,
 * NIEMALS so schreiben:
 *
 *   // FALSCH – SQL Injection möglich:
 *   db.query(`SELECT * FROM users WHERE email = '${email}'`);
 *
 * IMMER parametrisierte Queries verwenden:
 *
 *   // RICHTIG – PostgreSQL (node-postgres):
 *   db.query('SELECT * FROM users WHERE email = $1', [email]);
 *
 *   // RICHTIG – SQLite (better-sqlite3):
 *   db.prepare('SELECT * FROM users WHERE email = ?').get(email);
 *
 *   // RICHTIG – MySQL (mysql2):
 *   db.execute('SELECT * FROM users WHERE email = ?', [email]);
 *
 * Der Datenbanktyp bestimmt den Platzhalter ($1, ?, :name),
 * aber das Prinzip ist immer gleich: Werte NIEMALS in den Query-String einbauen.
 */
