import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiClient, ApiError, normalizeUser } from '../js/api.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
  };
}

function jsonResponse(status, body) {
  return { status, ok: status >= 200 && status < 300, json: async () => body };
}

function clientWith(handler, { storage } = {}) {
  const calls = [];
  const fetchFn = async (url, options) => {
    calls.push({ url, options });
    return handler(url, options, calls.length);
  };
  const client = new ApiClient({ base: '/api', fetchFn, storage: storage ?? memoryStorage() });
  return { client, calls };
}

test('normalizeUser bildet tenant_id auf tenantId ab', () => {
  const user = normalizeUser({ id: '1', email: 'a@b.de', name: 'A', role: 'inhaber', tenant_id: 't1' });
  assert.equal(user.tenantId, 't1');
});

test('setzt den Authorization-Header mit dem Access-Token', async () => {
  const { client, calls } = clientWith(() => jsonResponse(200, { items: [] }));
  client.accessToken = 'abc';
  await client.listReceipts();
  assert.equal(calls[0].options.headers.Authorization, 'Bearer abc');
});

test('bei 401 wird einmal ein Refresh gemacht und die Anfrage wiederholt', async () => {
  const storage = memoryStorage();
  storage.setItem('bk_refresh', 'r1');
  const { client, calls } = clientWith((url, _o, n) => {
    if (url.endsWith('/invoices') && n === 1) return jsonResponse(401, { error: 'abgelaufen' });
    if (url.endsWith('/auth/refresh')) return jsonResponse(200, { accessToken: 'neu', refreshToken: 'r2' });
    if (url.endsWith('/invoices')) return jsonResponse(200, { items: [{ id: 'i1' }] });
    return jsonResponse(500, {});
  }, { storage });
  client.accessToken = 'alt';

  const result = await client.listInvoices();
  assert.deepEqual(result.items, [{ id: 'i1' }]);
  assert.equal(client.accessToken, 'neu');
  assert.equal(storage.getItem('bk_refresh'), 'r2');
  assert.equal(calls.filter(c => c.url.endsWith('/auth/refresh')).length, 1);
});

test('scheitert der Refresh, wird die Sitzung gelöscht und kein Endlos-Loop erzeugt', async () => {
  const storage = memoryStorage();
  storage.setItem('bk_refresh', 'r1');
  const { client, calls } = clientWith((url) => {
    if (url.endsWith('/auth/refresh')) return jsonResponse(401, { error: 'ungültig' });
    return jsonResponse(401, { error: 'abgelaufen' });
  }, { storage });
  client.accessToken = 'alt';

  await assert.rejects(() => client.listInvoices(), err => err instanceof ApiError && err.status === 401);
  assert.equal(storage.getItem('bk_refresh'), null);
  assert.equal(calls.filter(c => c.url.endsWith('/auth/refresh')).length, 1);
});

test('login speichert Access- und Refresh-Token', async () => {
  const storage = memoryStorage();
  const { client } = clientWith((url) => {
    if (url.endsWith('/auth/login')) {
      return jsonResponse(200, { user: { id: '1', email: 'a@b.de', role: 'inhaber', tenant_id: 't1' }, accessToken: 'a', refreshToken: 'r' });
    }
    return jsonResponse(500, {});
  }, { storage });

  const user = await client.login('a@b.de', 'pw');
  assert.equal(user.tenantId, 't1');
  assert.equal(client.accessToken, 'a');
  assert.equal(storage.getItem('bk_refresh'), 'r');
});

test('ein Fehlerstatus wirft ApiError mit Meldung und Request-ID', async () => {
  const { client } = clientWith(() => jsonResponse(400, { error: 'Ungültige Eingabe', requestId: 'req-9' }));
  client.accessToken = 'abc';
  await assert.rejects(() => client.createInvoice({}), err =>
    err instanceof ApiError && err.status === 400 && err.message === 'Ungültige Eingabe' && err.requestId === 'req-9');
});

test('POST schickt JSON-Body und Idempotency-Key', async () => {
  const { client, calls } = clientWith(() => jsonResponse(201, { id: 'i1' }));
  client.accessToken = 'abc';
  await client.createReceipt({ vendor: 'X' }, 'key-1');
  assert.equal(calls[0].options.headers['Idempotency-Key'], 'key-1');
  assert.deepEqual(JSON.parse(calls[0].options.body), { vendor: 'X' });
});
