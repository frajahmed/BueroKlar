export class State {
  constructor() {
    this._tenantId = null;
    this._data = {
      user: null,
      lang: 'de',
      view: 'dashboard',
      invoices: [],
      receipts: [],
      employees: [],
      payrolls: [],
      kasseItems: [],
      kasseCart: [],
      contracts: [],
    };
    this._listeners = {};
  }

  // Call once after login with the authenticated user's tenantId.
  // All subsequent reads/writes are scoped to that tenant.
  initTenant(tenantId) {
    this._tenantId = tenantId;
    const tenantKeys = ['invoices', 'receipts', 'employees', 'payrolls', 'kasseItems', 'contracts'];
    for (const key of tenantKeys) {
      this._data[key] = this._seed(key, []);
    }
  }

  _storageKey(key) {
    if (!this._tenantId) throw new Error('State.initTenant() must be called before accessing tenant data');
    return `bk_${this._tenantId}_${key}`;
  }

  _seed(key, fallback) {
    try { return JSON.parse(localStorage.getItem(this._storageKey(key))) ?? fallback; }
    catch { return fallback; }
  }

  _persist(key) {
    const tenantKeys = ['invoices', 'receipts', 'employees', 'payrolls', 'kasseItems', 'contracts'];
    if (!tenantKeys.includes(key)) return;
    try { localStorage.setItem(this._storageKey(key), JSON.stringify(this._data[key])); }
    catch { /* storage full */ }
  }

  get(key) { return this._data[key]; }

  set(key, value) {
    this._data[key] = value;
    this._persist(key);
    this._emit(key, value);
  }

  push(key, item) {
    this._data[key] = [...(this._data[key] || []), item];
    this._persist(key);
    this._emit(key, this._data[key]);
  }

  on(key, fn) {
    (this._listeners[key] ??= []).push(fn);
  }

  _emit(key, value) {
    this._listeners[key]?.forEach(fn => fn(value));
  }
}
