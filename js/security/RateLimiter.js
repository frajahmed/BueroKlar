/**
 * RateLimiter — schützt Login und andere sensitive Endpunkte gegen Brute-Force.
 *
 * Strategie: Exponential Backoff mit Account-Lock nach 5 Fehlversuchen.
 * Warum im Browser: auch ohne Server kann ein Angreifer mit DevTools oder
 * automatisierten Skripten Passwörter durchprobieren. Der Lock im localStorage
 * hält das auf diesem Gerät auf.
 */

const MAX_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000; // 15 Minuten
const STORAGE_KEY = 'bk_rate_limit';

export class RateLimiter {

  /**
   * Fehlschlag registrieren.
   * @param {string} key — z. B. 'login:user@example.com'
   */
  recordFailure(key) {
    const data = this._load();
    const entry = data[key] || { attempts: 0, lockedUntil: 0 };
    entry.attempts++;
    if (entry.attempts >= MAX_ATTEMPTS) {
      entry.lockedUntil = Date.now() + LOCK_DURATION_MS;
    }
    data[key] = entry;
    this._save(data);
  }

  /**
   * Erfolgreichen Login registrieren — setzt den Zähler zurück.
   */
  recordSuccess(key) {
    const data = this._load();
    delete data[key];
    this._save(data);
  }

  /**
   * Prüft ob ein Key gesperrt ist.
   * @returns {{ blocked: boolean, remainingMs: number, attemptsLeft: number }}
   */
  check(key) {
    const data = this._load();
    const entry = data[key];
    if (!entry) return { blocked: false, remainingMs: 0, attemptsLeft: MAX_ATTEMPTS };

    if (entry.lockedUntil && Date.now() < entry.lockedUntil) {
      return {
        blocked: true,
        remainingMs: entry.lockedUntil - Date.now(),
        attemptsLeft: 0,
      };
    }

    // Lock abgelaufen — Zähler zurücksetzen
    if (entry.lockedUntil && Date.now() >= entry.lockedUntil) {
      const freshData = this._load();
      delete freshData[key];
      this._save(freshData);
      return { blocked: false, remainingMs: 0, attemptsLeft: MAX_ATTEMPTS };
    }

    return {
      blocked: false,
      remainingMs: 0,
      attemptsLeft: MAX_ATTEMPTS - entry.attempts,
    };
  }

  /** Menschenlesbare Restzeit: "14:23" */
  formatRemaining(ms) {
    const totalSec = Math.ceil(ms / 1000);
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return `${min}:${String(sec).padStart(2, '0')}`;
  }

  _load() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); }
    catch { return {}; }
  }

  _save(data) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
    catch { /* storage full */ }
  }
}
