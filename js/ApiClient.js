export class ApiError extends Error {
  constructor(status, requestId) {
    super(status ? `HTTP ${status}` : 'Network error');
    this.status = status;
    this.requestId = requestId;
  }
}

export class ApiClient {
  #session = null;
  #refreshing = null;
  #epoch = 0;

  constructor({
    fetcher = globalThis.fetch, onSessionExpired = () => {},
    sessionEvents = typeof window === 'undefined' ? null : new BroadcastChannel('bk-session'),
  } = {}) {
    this.fetcher = fetcher;
    this.onSessionExpired = onSessionExpired;
    this.sessionEvents = sessionEvents;
    sessionEvents?.addEventListener('message', () => this.#expire());
  }

  async login(credentials) {
    return this.#authenticate('login', credentials);
  }

  async register(details) {
    return this.#authenticate('register', details);
  }

  async restore() {
    try {
      return await this.#refresh();
    } catch (error) {
      if (error.status === 401) return null;
      throw error;
    }
  }

  async logout() {
    await this.#refreshing?.catch(() => {});
    await this.#browserAuth('logout');
    this.#epoch++;
    this.#session = null;
    this.sessionEvents?.postMessage('changed');
  }

  async request(path, { method = 'GET', body, idempotencyKey } = {}) {
    const session = this.#session;
    if (!session) throw new ApiError(401);

    const headers = {};
    if (method === 'POST') headers['Idempotency-Key'] = idempotencyKey ?? crypto.randomUUID();
    const sentToken = session.accessToken;
    const send = () => this.#send(path, { method, body, headers: {
      ...headers, Authorization: `Bearer ${session.accessToken}`,
    } });

    let response = await send();
    this.#requireCurrent(session);
    if (response.status === 401) {
      if (session.accessToken === sentToken) await this.#refresh();
      this.#requireCurrent(session);
      response = await send();
      this.#requireCurrent(session);
      if (response.status === 401) this.#expire();
    }
    const data = await this.#read(response);
    this.#requireCurrent(session);
    return data;
  }

  async #authenticate(action, body) {
    const session = await this.#browserAuth(action, body);
    this.#epoch++;
    this.#session = session;
    this.sessionEvents?.postMessage('changed');
    return session.user;
  }

  #refresh() {
    this.#refreshing ??= this.#refreshSession().finally(() => { this.#refreshing = null; });
    return this.#refreshing;
  }

  async #refreshSession() {
    const current = this.#session;
    const epoch = this.#epoch;
    try {
      const session = await this.#browserAuth('refresh');
      if (epoch !== this.#epoch) throw new ApiError(401);
      if (current) {
        this.#requireCurrent(current);
        const { id, tenant_id, role } = current.user;
        if (id !== session.user.id || tenant_id !== session.user.tenant_id || role !== session.user.role) {
          throw new ApiError(401);
        }
        current.accessToken = session.accessToken;
      } else {
        this.#session = session;
      }
      return session.user;
    } catch (error) {
      if (error.status === 401 && current && current === this.#session) this.#expire();
      throw error;
    }
  }

  #requireCurrent(session) {
    if (session !== this.#session) throw new ApiError(401);
  }

  #expire() {
    this.#epoch++;
    const wasSignedIn = Boolean(this.#session);
    this.#session = null;
    if (wasSignedIn) this.onSessionExpired();
  }

  #browserAuth(action, body = {}) {
    const send = async () => this.#read(await this.#send(`auth/${action}`, {
      method: 'POST', body, headers: { 'X-Bueroklar-Client': 'browser' },
    }));
    const locks = globalThis.navigator?.locks;
    return locks ? locks.request('bk-browser-session', send) : send();
  }

  async #send(path, { method, body, headers }) {
    try {
      return await this.fetcher(`/api/${path}`, {
        method, credentials: 'same-origin', cache: 'no-store', redirect: 'error',
        headers: { ...headers, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0);
    }
  }

  async #read(response) {
    const requestId = response.headers.get('X-Request-Id');
    if (!response.ok) throw new ApiError(response.status, requestId);
    if (response.status === 204) return null;
    try {
      return await response.json();
    } catch {
      throw new ApiError(0, requestId);
    }
  }
}
