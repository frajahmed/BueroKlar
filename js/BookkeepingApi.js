import { Employee } from './models/Employee.js';

const pageSize = 100;
const fromApi = {
  invoices: row => ({
    id: row.id, nr: row.nr, customer: row.customer, service: row.service,
    date: row.date.slice(0, 10), net: Number(row.net), gross: Number(row.gross),
    vatRate: Number(row.vat_rate), paymentDays: row.payment_days, status: row.status,
  }),
  receipts: row => ({
    id: row.id, vendor: row.vendor, category: row.category, note: row.note,
    date: row.date.slice(0, 10), amount: Number(row.amount),
    net: Number(row.net), vatRate: Number(row.vat_rate),
  }),
  employees: row => new Employee({
    id: row.id, firstName: row.first_name, lastName: row.last_name,
    gross: Number(row.salary_gross), taxClass: row.tax_class,
    type: row.employment_type, startDate: row.start_date.slice(0, 10),
  }),
};

export async function loadRecords(api, resource, isCurrent) {
  const rows = new Map();
  for (let offset = 0; isCurrent(); offset += pageSize) {
    const page = await api.request(`${resource}?limit=${pageSize}&offset=${offset}`);
    for (const row of page.items) rows.set(row.id, fromApi[resource](row));
    if (!page.hasMore) break;
  }
  return [...rows.values()];
}

export function recordSubmission(api, resource) {
  let previousBody;
  let idempotencyKey;
  return async body => {
    const serialized = JSON.stringify(body);
    if (serialized !== previousBody) {
      idempotencyKey = crypto.randomUUID();
      previousBody = serialized;
    }
    const row = await api.request(resource, { method: 'POST', body, idempotencyKey });
    previousBody = undefined;
    return fromApi[resource](row);
  };
}
