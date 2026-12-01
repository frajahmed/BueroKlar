/**
 * Crypto — einweg-Hashing und symmetrische Verschlüsselung via Web Crypto API.
 *
 * Warum PBKDF2 statt bcrypt/argon2:
 *   bcrypt/argon2 laufen nicht nativ im Browser ohne WASM-Bundle.
 *   PBKDF2 ist im Web Crypto Standard enthalten, läuft in allen Browsern,
 *   und ist mit 310.000 Iterationen (OWASP-Empfehlung 2024) sicher genug
 *   für eine localStorage-basierte App ohne Server.
 *
 * Warum SHA-256 als PRF für PBKDF2:
 *   SHA-512 ist auf 32-Bit-Systemen langsamer, bietet aber für Passwort-
 *   Hashing keinen praktischen Vorteil gegenüber SHA-256 bei gleicher
 *   Iterationszahl.
 */

const PBKDF2_ITERATIONS = 310_000;
const SALT_BYTES = 32;
const KEY_BITS = 256;

export const Crypto = {

  /**
   * Passwort hashen — gibt einen hex-String zurück: salt:hash
   * Einweg: aus dem Hash kann das Passwort NICHT zurückgewonnen werden.
   */
  async hashPassword(password) {
    const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
    const hash = await _pbkdf2(password, salt);
    return _toHex(salt) + ':' + _toHex(hash);
  },

  /**
   * Passwort gegen gespeicherten Hash prüfen.
   * Gibt true zurück, wenn das Passwort stimmt.
   */
  async verifyPassword(password, stored) {
    const [saltHex, hashHex] = stored.split(':');
    if (!saltHex || !hashHex) return false;
    const salt = _fromHex(saltHex);
    const expected = _fromHex(hashHex);
    const actual = await _pbkdf2(password, salt);
    return _timingSafeEqual(actual, expected);
  },

  /**
   * Zufälliges Token erzeugen (für CSRF, Session-IDs).
   * 32 Bytes = 256 Bit Entropie.
   */
  randomToken(bytes = 32) {
    return _toHex(crypto.getRandomValues(new Uint8Array(bytes)));
  },

  /**
   * Sensible Daten (z. B. Zahlungsinformationen) symmetrisch verschlüsseln.
   * Gibt einen Base64-String zurück: iv:ciphertext
   * Der Schlüssel kommt aus einem nutzerspezifischen Secret (tenantId + salt).
   */
  async encrypt(plaintext, keyMaterial) {
    const key = await _deriveAesKey(keyMaterial);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(plaintext);
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
    return _toB64(iv) + ':' + _toB64(new Uint8Array(ciphertext));
  },

  /**
   * Verschlüsselte Daten entschlüsseln.
   * Gibt null zurück wenn das Secret falsch oder die Daten beschädigt sind.
   */
  async decrypt(ciphertext, keyMaterial) {
    try {
      const [ivB64, dataB64] = ciphertext.split(':');
      const key = await _deriveAesKey(keyMaterial);
      const iv = _fromB64(ivB64);
      const data = _fromB64(dataB64);
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
      return new TextDecoder().decode(plain);
    } catch {
      return null;
    }
  },

  /**
   * Input-String für sicheres Einsetzen in innerHTML escapen.
   * Verhindert XSS wenn Nutzerdaten in HTML-Strings eingebettet werden.
   */
  escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#x27;');
  },

  /**
   * E-Mail-Adresse validieren.
   */
  isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email).trim());
  },

  /**
   * Passwort-Stärke prüfen. Gibt { ok, reason } zurück.
   * Mindestanforderungen: 8 Zeichen, 1 Großbuchstabe, 1 Zahl.
   */
  checkPasswordStrength(password) {
    if (password.length < 8)        return { ok: false, reason: 'Mindestens 8 Zeichen' };
    if (!/[A-Z]/.test(password))    return { ok: false, reason: 'Mindestens 1 Großbuchstabe' };
    if (!/[0-9]/.test(password))    return { ok: false, reason: 'Mindestens 1 Zahl' };
    return { ok: true, reason: '' };
  },
};

// ── private Hilfsfunktionen ───────────────────────────────────────────────────

async function _pbkdf2(password, salt) {
  const keyMat = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITERATIONS },
    keyMat,
    KEY_BITS,
  );
  return new Uint8Array(bits);
}

async function _deriveAesKey(material) {
  const keyMat = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(material),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: new TextEncoder().encode('bueroklar-aes-salt-v1'),
      iterations: 100_000,
    },
    keyMat,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

// Timing-safe Vergleich verhindert Timing-Angriffe beim Hash-Vergleich
function _timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function _toHex(bytes) {
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

function _fromHex(hex) {
  const arr = new Uint8Array(hex.length / 2);
  for (let i = 0; i < arr.length; i++) arr[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return arr;
}

function _toB64(bytes) {
  return btoa(String.fromCharCode(...bytes));
}

function _fromB64(b64) {
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
}
