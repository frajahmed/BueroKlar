import { API_BASE } from './config.js';

const REFRESH_STORAGE_KEY = 'bk_refresh';

export class ApiError extends Error {
  constructor(status, message, requestId) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.requestId = requestId;
  }
}

export function normalizeUser(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    email: raw.email,
    name: raw.name,
    role: raw.role,
    branch: raw.branch ?? null,
    tenantId: raw.tenantId ?? raw.tenant_id,
  };
}

// Der Access-Token lebt nur im Speicher. Der Refresh-Token übersteht ein Reload im
// localStorage — Übergangslösung bis zum HttpOnly-Cookie (siehe docs/ROADMAP.md, Phase 1).
export class ApiClient {
  constructor({ base = API_BASE, fetchFn, storage } = {}) {
    this.base = base;
    this.fetch = fetchFn ?? globalThis.fetch?.bind(globalThis);
    this.storage = storage ?? globalThis.localStorage;
    this.accessToken = null;
    this._refreshPromise = null;
  }

  get refreshToken() {
    return this.storage?.getItem(REFRESH_STORAGE_KEY) ?? null;
  }

  setSession({ accessToken, refreshToken }) {
    this.accessToken = accessToken ?? null;
    if (refreshToken) this.storage?.setItem(REFRESH_STORAGE_KEY, refreshToken);
  }

  clearSession() {
    this.accessToken = null;
    this.storage?.removeItem(REFRESH_STORAGE_KEY);
  }

  async request(method, path, { body, idempotencyKey, auth = true, _retry = true } = {}) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (auth && this.accessToken) headers.Authorization = `Bearer ${this.accessToken}`;
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

    const response = await this.fetch(`${this.base}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    if (response.status === 401 && auth && _retry && this.refreshToken) {
      const refreshed = await this._refreshOnce();
      if (refreshed) return this.request(method, path, { body, idempotencyKey, auth, _retry: false });
    }

    return this._parse(response);
  }

  async _parse(response) {
    if (response.status === 204) return null;
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new ApiError(response.status, data.error || 'Anfrage fehlgeschlagen', data.requestId);
    }
    return data;
  }

  // Mehrere gleichzeitige 401 teilen sich einen Refresh, statt ihn mehrfach auszulösen.
  _refreshOnce() {
    this._refreshPromise ??= this._doRefresh().finally(() => { this._refreshPromise = null; });
    return this._refreshPromise;
  }

  async _doRefresh() {
    const token = this.refreshToken;
    if (!token) return false;
    try {
      const response = await this.fetch(`${this.base}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ refreshToken: token }),
      });
      if (!response.ok) { this.clearSession(); return false; }
      const data = await response.json();
      this.setSession(data);
      return true;
    } catch {
      return false;
    }
  }

  async login(email, password) {
    const data = await this.request('POST', '/auth/login', { body: { email, password }, auth: false });
    this.setSession(data);
    return normalizeUser(data.user);
  }

  async register(payload) {
    const data = await this.request('POST', '/auth/register', { body: payload, auth: false });
    this.setSession(data);
    return normalizeUser(data.user);
  }

  async restore() {
    if (!this.refreshToken) return null;
    const ok = await this._refreshOnce();
    if (!ok) return null;
    const data = await this.request('GET', '/users/me');
    return normalizeUser(data);
  }

  async logout() {
    const token = this.refreshToken;
    this.clearSession();
    if (!token) return;
    await this.fetch(`${this.base}/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: token }),
    }).catch(() => {});
  }

  listInvoices() { return this.request('GET', '/invoices'); }
  createInvoice(body, idempotencyKey) { return this.request('POST', '/invoices', { body, idempotencyKey }); }
  setInvoiceStatus(id, status) { return this.request('PATCH', `/invoices/${id}/status`, { body: { status } }); }

  listReceipts() { return this.request('GET', '/receipts'); }
  createReceipt(body, idempotencyKey) { return this.request('POST', '/receipts', { body, idempotencyKey }); }

  listEmployees() { return this.request('GET', '/employees'); }
  createEmployee(body, idempotencyKey) { return this.request('POST', '/employees', { body, idempotencyKey }); }
}
