import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createIdempotency } from '../lib/idempotency.js';

function fakeStore() {
  const data = new Map();
  return {
    async set(key, value, { NX } = {}) {
      if (NX && data.has(key)) return null;
      data.set(key, value);
      return 'OK';
    },
    async get(key) { return data.get(key) ?? null; },
    async del(key) { data.delete(key); },
  };
}

function fakeRes() {
  const res = new EventEmitter();
  res.statusCode = 200;
  res.writableFinished = true;
  res.headers = {};
  res.set = (k, v) => { res.headers[k] = v; };
  res.status = code => { res.statusCode = code; return res; };
  res.json = body => { res.sent = body; return res; };
  return res;
}

function fakeReq(key, body) {
  return {
    method: 'POST', baseUrl: '/api/invoices', body,
    tenantId: 't1', user: { sub: 'u1' },
    get: name => (name === 'Idempotency-Key' ? key : undefined),
  };
}

test('ohne Header läuft die Anfrage normal durch', async () => {
  const middleware = createIdempotency(() => fakeStore());
  let called = false;
  await middleware(fakeReq(undefined, {}), fakeRes(), () => { called = true; });
  assert.equal(called, true);
});

test('zweite Anfrage mit gleichem Key liefert die gespeicherte Antwort', async () => {
  const store = fakeStore();
  const middleware = createIdempotency(() => store);

  const firstRes = fakeRes();
  await middleware(fakeReq('key-12345678', { a: 1 }), firstRes, () => {});
  firstRes.status(201).json({ id: 'inv-1' });
  await new Promise(resolve => setImmediate(resolve));

  const secondRes = fakeRes();
  let reachedHandler = false;
  await middleware(fakeReq('key-12345678', { a: 1 }), secondRes, () => { reachedHandler = true; });

  assert.equal(reachedHandler, false);
  assert.equal(secondRes.statusCode, 201);
  assert.deepEqual(secondRes.sent, { id: 'inv-1' });
  assert.equal(secondRes.headers['Idempotent-Replay'], 'true');
});

test('gleicher Key mit anderem Inhalt wird abgelehnt', async () => {
  const store = fakeStore();
  const middleware = createIdempotency(() => store);
  await middleware(fakeReq('key-12345678', { a: 1 }), fakeRes(), () => {});

  const res = fakeRes();
  await middleware(fakeReq('key-12345678', { a: 2 }), res, () => {});
  assert.equal(res.statusCode, 422);
});

test('parallele Anfrage während der Verarbeitung bekommt 409', async () => {
  const store = fakeStore();
  const middleware = createIdempotency(() => store);
  await middleware(fakeReq('key-12345678', { a: 1 }), fakeRes(), () => {});

  const res = fakeRes();
  await middleware(fakeReq('key-12345678', { a: 1 }), res, () => {});
  assert.equal(res.statusCode, 409);
});

test('Serverfehler wird nicht gespeichert, ein Retry ist erlaubt', async () => {
  const store = fakeStore();
  const middleware = createIdempotency(() => store);

  const firstRes = fakeRes();
  await middleware(fakeReq('key-12345678', { a: 1 }), firstRes, () => {});
  firstRes.status(500).json({ error: 'x' });
  await new Promise(resolve => setImmediate(resolve));

  let retried = false;
  await middleware(fakeReq('key-12345678', { a: 1 }), fakeRes(), () => { retried = true; });
  assert.equal(retried, true);
});

test('ungültiges Key-Format wird abgelehnt', async () => {
  const middleware = createIdempotency(() => fakeStore());
  const res = fakeRes();
  await middleware(fakeReq('kurz', {}), res, () => {});
  assert.equal(res.statusCode, 400);
});
