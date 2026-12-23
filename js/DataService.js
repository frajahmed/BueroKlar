function newKey() {
  return globalThis.crypto?.randomUUID?.() ?? `k-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function invoiceToServer(form) {
  return {
    customer: form.customer,
    service: form.service,
    net: Number(form.net),
    vatRate: Number(form.vatRate),
  };
}

function receiptToServer(form) {
  return {
    vendor: form.vendor,
    category: form.category,
    amount: Number(form.amount),
    vatRate: Number(form.vatRate),
    date: form.date || undefined,
    note: form.note || undefined,
  };
}

function employeeFromServer(row) {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    fullName: `${row.first_name} ${row.last_name}`,
    type: row.position ?? 'fulltime',
    gross: Number(row.salary_gross),
    taxClass: row.tax_class,
    startDate: row.start_date,
  };
}

function employeeToServer(form) {
  return {
    firstName: form.firstName,
    lastName: form.lastName,
    startDate: form.startDate,
    salaryGross: Number(form.gross),
    taxClass: Number(form.taxClass),
    position: form.type || undefined,
  };
}

// Die API ist die Quelle der Wahrheit. Der State spiegelt sie und cacht in localStorage,
// damit die Oberfläche bei einem kurzen Netzausfall nicht leer ist.
export class DataService {
  constructor(app, api) {
    this.app = app;
    this.api = api;
  }

  async loadAll() {
    const role = this.app.state.get('user')?.role;
    const jobs = [];

    if (['inhaber', 'buch'].includes(role)) {
      jobs.push(['invoices', () => this.api.listInvoices()]);
    }
    if (['inhaber', 'buch', 'emp'].includes(role)) {
      jobs.push(['receipts', () => this.api.listReceipts()]);
    }
    if (role === 'inhaber') {
      jobs.push(['employees', () => this.api.listEmployees()]);
    }

    const results = await Promise.allSettled(jobs.map(([, fn]) => fn()));
    results.forEach((result, index) => {
      if (result.status !== 'fulfilled') return;
      const [key] = jobs[index];
      const items = result.value.items ?? [];
      this.app.state.set(key, key === 'employees' ? items.map(employeeFromServer) : items);
    });

    const failed = results.filter(r => r.status === 'rejected').length;
    if (failed) this.app.toast?.show('Einige Daten kamen aus dem lokalen Cache.', 'warn');
  }

  async createInvoice(form) {
    const row = await this.api.createInvoice(invoiceToServer(form), newKey());
    this.app.state.push('invoices', row);
    return row;
  }

  async createReceipt(form) {
    const row = await this.api.createReceipt(receiptToServer(form), newKey());
    this.app.state.push('receipts', row);
    return row;
  }

  async createEmployee(form) {
    const row = await this.api.createEmployee(employeeToServer(form), newKey());
    const mapped = employeeFromServer(row);
    this.app.state.push('employees', mapped);
    return mapped;
  }
}
