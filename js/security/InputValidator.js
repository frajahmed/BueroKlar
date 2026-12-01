export const InputValidator = {

  // Für alle Nutzerdaten in innerHTML — textContent bevorzugen wo kein HTML nötig.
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

  amount(value) {
    const n = parseFloat(String(value).replace(',', '.'));
    if (!isFinite(n) || n < 0) return null;
    return Math.round(n * 100) / 100;
  },

  email(value) {
    const trimmed = String(value || '').trim().toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed) ? trimmed : null;
  },

  text(value, maxLen = 500) {
    return String(value || '').trim().slice(0, maxLen);
  },

  iban(value) {
    const iban = String(value || '').replace(/\s/g, '').toUpperCase();
    if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{4,}$/.test(iban)) return null;
    const numeric = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, c => c.charCodeAt(0) - 55);
    let rem = 0;
    for (const ch of numeric) rem = (rem * 10 + parseInt(ch)) % 97;
    return rem === 1 ? iban : null;
  },

  date(value) {
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d.toISOString().split('T')[0];
  },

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
      if (val == null || val === '') { data[field] = null; continue; }
      const result = { email: this.email, amount: this.amount, iban: this.iban, date: this.date }[type]?.(val) ?? this.text(val);
      if (result === null) errors[field] = `Ungültig (${type})`;
      else data[field] = result;
    }
    return { valid: Object.keys(errors).length === 0, errors, data };
  },
};

/*
 * SQL-Injection-Referenz für spätere Backend-Anbindung:
 *
 * NIEMALS:  db.query(`SELECT * FROM users WHERE email = '${email}'`)
 * Immer:    db.query('SELECT * FROM users WHERE email = $1', [email])   // PostgreSQL
 *           db.prepare('SELECT * FROM users WHERE email = ?').get(email) // SQLite
 */
