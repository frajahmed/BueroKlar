export class State {
  constructor() {
    this.startSession(null);
  }

  startSession(user) {
    this._data = {
      user,
      view: null,
      invoices: [],
      receipts: [],
      employees: [],
      kasseCart: [],
      contracts: [],
    };
  }

  get(key) { return this._data[key]; }

  set(key, value) { this._data[key] = value; }

  push(key, item) {
    this.set(key, [...this.get(key), item]);
  }
}
