import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadRecords, recordSubmission } from '../js/BookkeepingApi.js';
import { State } from '../js/State.js';

const receipt = id => ({ id, vendor: 'A', category: 'Bürobedarf', date: '2026-12-01T00:00:00.000Z',
  amount: '119.00', net: '100.00', vat_rate: 19 });

test('receipt lists use limit and offset and normalize amounts for dashboard totals', async () => {
  const paths = [];
  const api = { request: async path => {
    paths.push(path);
    return paths.length === 1 ? { items: [receipt('a')], hasMore: true } :
      { items: [receipt('a'), receipt('b')], hasMore: false };
  } };
  const records = await loadRecords(api, 'receipts', () => true);
  assert.deepEqual(paths, ['receipts?limit=100&offset=0', 'receipts?limit=100&offset=100']);
  assert.deepEqual(records.map(row => [row.id, row.amount, row.date]), [
    ['a', 119, '2026-12-01'], ['b', 119, '2026-12-01'],
  ]);
});

test('a failed creation keeps its key for the same draft', async () => {
  const keys = [];
  const api = { request: async (_path, { idempotencyKey }) => {
    keys.push(idempotencyKey);
    if (keys.length === 1) throw new Error('Connection interrupted');
    return receipt('a');
  } };
  const submit = recordSubmission(api, 'receipts');
  await assert.rejects(submit({ amount: 119 }));
  assert.equal((await submit({ amount: 119 })).id, 'a');
  await submit({ amount: 119 });
  assert.ok(keys[0]);
  assert.equal(keys[0], keys[1]);
  assert.notEqual(keys[1], keys[2]);
});

test('employees retain server IDs and the employment type used in payroll previews', async () => {
  const api = { request: async () => ({ hasMore: false, items: [{
    id: 'server-id', first_name: 'Ada', last_name: 'A', salary_gross: '420.00',
    tax_class: 1, start_date: '2026-12-01', employment_type: 'minijob',
  }] }) };
  const [employee] = await loadRecords(api, 'employees', () => true);
  assert.equal(employee.id, 'server-id');
  assert.equal(employee.fullName, 'Ada A');
  assert.equal(employee.calcNet().net, 420);
});

test('a new session starts with empty business data', () => {
  const state = new State();
  state.startSession({ tenant_id: 'a' });
  state.set('receipts', [{ id: 'private' }]);
  state.startSession({ tenant_id: 'b' });
  assert.deepEqual(state.get('receipts'), []);
});
