import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { test } from 'node:test';

const origin = 'http://localhost:8080';
const password = 'LocalTest12';

async function startApi(t) {
  const child = spawn(process.execPath, ['server.js'], {
    env: { ...process.env, PORT: '0', CORS_ORIGIN: origin },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const exit = once(child, 'exit');
  t.after(async () => {
    child.kill('SIGTERM');
    await exit;
  });
  const stdout = createInterface({ input: child.stdout });
  for await (const line of stdout) {
    const event = JSON.parse(line);
    if (event.message === 'API ready') return `http://127.0.0.1:${event.port}/api/`;
  }
  assert.fail('API exited before listening');
}

test('browser session, API writes and tenant-scoped reads', {
  skip: process.env.RUN_API_INTEGRATION !== '1',
  timeout: 25_000,
}, async t => {
  const url = await startApi(t);
  const call = (path, { method = 'GET', body, token, headers = {} } = {}) => fetch(url + path, {
    method,
    headers: {
      ...headers,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(5_000),
  });
  const auth = (action, body, headers = {}) => call(`auth/${action}`, {
    method: 'POST', body,
    headers: { Origin: origin, 'X-Bueroklar-Client': 'browser', ...headers },
  });
  const register = async (role = 'inhaber') => {
    const email = `${randomUUID()}@example.test`;
    const response = await auth('register', { email, password, name: 'CI Test', role });
    assert.equal(response.status, 201);
    const cookie = response.headers.get('Set-Cookie');
    assert.match(cookie, /; HttpOnly/i);
    assert.match(cookie, /; Secure/i);
    assert.match(cookie, /; SameSite=Strict/i);
    const data = await response.json();
    assert.equal(data.refreshToken, undefined);
    return { email, accessToken: data.accessToken };
  };

  const accountA = await register();
  const accountB = await register();
  const employeeAccount = await register('emp');
  const advisorAccount = await register('stb');
  const login = await auth('login', { email: accountA.email, password });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('Set-Cookie').split(';')[0];
  const refresh = await auth('refresh', {}, { Cookie: cookie });
  assert.equal(refresh.status, 200);
  const rotatedCookie = refresh.headers.get('Set-Cookie').split(';')[0];
  assert.notEqual(rotatedCookie, cookie);
  const { accessToken } = await refresh.json();

  const records = {
    invoices: { customer: 'Kunde', service: 'Beratung', net: 100, vatRate: 19, paymentDays: 14 },
    receipts: { vendor: 'Lieferant', category: 'Bürobedarf', amount: 119, vatRate: 19 },
    employees: { firstName: 'Ada', lastName: 'Muster', salaryGross: 480, startDate: '2026-12-01',
      taxClass: 1, type: 'minijob' },
  };
  for (const [resource, body] of Object.entries(records)) {
    const create = await call(resource, {
      method: 'POST', token: accessToken, body, headers: { 'Idempotency-Key': randomUUID() },
    });
    assert.equal(create.status, 201, resource);
    const item = await create.json();
    if (resource === 'invoices') {
      assert.equal(item.nr, 'RE-0001');
      assert.equal(Number(item.gross), 119);
    }
    if (resource === 'receipts') assert.equal(Number(item.net), 100);
    if (resource === 'employees') assert.equal(item.employment_type, 'minijob');

    const list = `${resource}?limit=10&offset=0`;
    const own = await call(list, { token: accessToken });
    assert.equal(own.status, 200);
    assert.deepEqual((await own.json()).items.map(row => row.id), [item.id]);
    const other = await call(list, { token: accountB.accessToken });
    assert.equal(other.status, 200);
    assert.deepEqual((await other.json()).items, []);
  }

  const forbidden = await call('employees', { token: employeeAccount.accessToken });
  assert.equal(forbidden.status, 403);
  assert.deepEqual(await forbidden.json(), { requestId: forbidden.headers.get('X-Request-Id') });
  assert.equal((await call('receipts', { token: advisorAccount.accessToken })).status, 403);

  const logout = await auth('logout', {}, { Cookie: rotatedCookie });
  assert.equal(logout.status, 200);
  const ended = await auth('refresh', {}, { Cookie: rotatedCookie });
  assert.equal(ended.status, 401);
});
