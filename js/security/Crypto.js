// PBKDF2 weil bcrypt/argon2 ohne WASM-Bundle nicht im Browser laufen.
const PBKDF2_ITERATIONS = 310_000; // OWASP-Empfehlung 2024
const SALT_BYTES = 32;
const KEY_BITS = 256;

export const Crypto = {

  async hashPassword(password) {
    const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
    const hash = await _pbkdf2(password, salt);
    return _toHex(salt) + ':' + _toHex(hash);
  },

  async verifyPassword(password, stored) {
    const [saltHex, hashHex] = stored.split(':');
    if (!saltHex || !hashHex) return false;
    const actual = await _pbkdf2(password, _fromHex(saltHex));
    return _timingSafeEqual(actual, _fromHex(hashHex));
  },

  randomToken(bytes = 32) {
    return _toHex(crypto.getRandomValues(new Uint8Array(bytes)));
  },

  async encrypt(plaintext, keyMaterial) {
    const key = await _deriveAesKey(keyMaterial);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(plaintext),
    );
    return _toB64(iv) + ':' + _toB64(new Uint8Array(ciphertext));
  },

  async decrypt(ciphertext, keyMaterial) {
    try {
      const [ivB64, dataB64] = ciphertext.split(':');
      const key = await _deriveAesKey(keyMaterial);
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: _fromB64(ivB64) },
        key,
        _fromB64(dataB64),
      );
      return new TextDecoder().decode(plain);
    } catch {
      return null;
    }
  },

  escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#x27;')
      .replace(/\//g, '&#x2F;');
  },

  isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email).trim());
  },

  checkPasswordStrength(password) {
    if (password.length < 8)      return { ok: false, reason: 'Mindestens 8 Zeichen' };
    if (!/[A-Z]/.test(password))  return { ok: false, reason: 'Mindestens 1 Großbuchstabe' };
    if (!/[0-9]/.test(password))  return { ok: false, reason: 'Mindestens 1 Zahl' };
    return { ok: true, reason: '' };
  },
};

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
      salt: new TextEncoder().encode('bueroklar-aes-v1'),
      iterations: 100_000,
    },
    keyMat,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

// Bitweises OR über alle Bytes verhindert Early-Exit — kein Timing-Leak.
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
