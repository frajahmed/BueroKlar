const MAX_ATTEMPTS = 5;
const LOCK_MS = 15 * 60 * 1000;
const STORAGE_KEY = 'bk_rate_limit';

export class RateLimiter {

  recordFailure(key) {
    const data = this._load();
    const entry = data[key] || { attempts: 0, lockedUntil: 0 };
    entry.attempts++;
    if (entry.attempts >= MAX_ATTEMPTS) {
      entry.lockedUntil = Date.now() + LOCK_MS;
    }
    data[key] = entry;
    this._save(data);
  }

  recordSuccess(key) {
    const data = this._load();
    delete data[key];
    this._save(data);
  }

  check(key) {
    const data = this._load();
    const entry = data[key];
    if (!entry) return { blocked: false, remainingMs: 0, attemptsLeft: MAX_ATTEMPTS };

    if (entry.lockedUntil && Date.now() < entry.lockedUntil) {
      return { blocked: true, remainingMs: entry.lockedUntil - Date.now(), attemptsLeft: 0 };
    }

    if (entry.lockedUntil && Date.now() >= entry.lockedUntil) {
      const fresh = this._load();
      delete fresh[key];
      this._save(fresh);
      return { blocked: false, remainingMs: 0, attemptsLeft: MAX_ATTEMPTS };
    }

    return { blocked: false, remainingMs: 0, attemptsLeft: MAX_ATTEMPTS - entry.attempts };
  }

  formatRemaining(ms) {
    const s = Math.ceil(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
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
