import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiClient, ApiError } from '../js/ApiClient.js';

const user = { id: 'alice', tenant_id: 'tenant-a', role: 'inhaber' };
const session = (accessToken, sessionUser = user) => Response.json({ user: sessionUser, accessToken });
const unauthorized = () => new Response(null, { status: 401 });

test('session restore uses the cookie and login never sends a refresh token', async () => {
  const calls = [];
  const api = new ApiClient({ fetcher: async (path, options) => {
    calls.push({ path, options });
    return session('valid');
  } });

  assert.deepEqual(await api.restore(), user);
  assert.deepEqual(await api.login({ email: 'alice@example.test', password: 'LocalTest12' }), user);
  assert.equal(calls[0].path, '/api/auth/refresh');
  assert.equal(calls[0].options.body, '{}');
  assert.equal(calls[0].options.credentials, 'same-origin');
  assert.equal(calls[0].options.headers['X-Bueroklar-Client'], 'browser');
  assert.equal('refreshToken' in JSON.parse(calls[1].options.body), false);
});

test('concurrent 401s share one refresh and the retried POST keeps its key and payload', async () => {
  let refreshes = 0;
  const posts = [];
  const api = new ApiClient({ fetcher: async (path, options) => {
    if (path === '/api/auth/login') return session('old');
    if (path === '/api/auth/refresh') {
      refreshes++;
      return session('new');
    }
    if (options.method === 'POST') posts.push(options);
    if (options.headers.Authorization === 'Bearer old') return unauthorized();
    return Response.json({ ok: true });
  } });

  await api.login({});
  const record = { vendor: 'A', amount: 119 };
  await Promise.all([api.request('receipts'), api.request('receipts', { method: 'POST', body: record })]);
  assert.equal(refreshes, 1);
  assert.equal(posts.length, 2);
  assert.ok(posts[0].headers['Idempotency-Key']);
  assert.equal(posts[1].headers['Idempotency-Key'], posts[0].headers['Idempotency-Key']);
  assert.deepEqual(JSON.parse(posts[1].body), record);
});

test('refresh cannot switch the identity behind an existing API request', async () => {
  let expired = 0;
  let requests = 0;
  const api = new ApiClient({
    onSessionExpired: () => { expired++; },
    fetcher: async path => {
      if (path === '/api/auth/login') return session('old');
      if (path === '/api/auth/refresh') return session('new', { ...user, tenant_id: 'tenant-b' });
      requests++;
      return unauthorized();
    },
  });

  await api.login({});
  await assert.rejects(api.request('receipts'), { status: 401 });
  await assert.rejects(api.request('invoices'), { status: 401 });
  assert.equal(expired, 1);
  assert.equal(requests, 1);
});

test('a session change in another tab invalidates the signed-in tab', async () => {
  const events = new EventTarget();
  events.postMessage = () => {};
  const api = new ApiClient({ sessionEvents: events, fetcher: async () => session('valid') });
  await api.login({});
  events.dispatchEvent(new Event('message'));
  await assert.rejects(api.request('employees'), { status: 401 });
});

test('API errors are reduced to status and request ID without refreshing on a 403', async () => {
  const paths = [];
  const api = new ApiClient({ fetcher: async path => {
    paths.push(path);
    return path === '/api/auth/login' ? session('valid') :
      Response.json({ error: 'internal detail' }, { status: 403, headers: { 'X-Request-Id': 'request-123' } });
  } });
  await api.login({});
  await assert.rejects(api.request('employees'), error => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 403);
    assert.equal(error.requestId, 'request-123');
    assert.equal(error.message, 'HTTP 403');
    return true;
  });
  assert.deepEqual(paths, ['/api/auth/login', '/api/employees']);
});
