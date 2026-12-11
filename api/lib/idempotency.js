import { createHash } from 'node:crypto';

const KEY_FORMAT = /^[A-Za-z0-9_-]{8,128}$/;
const PENDING_SECONDS = 60;
const RESULT_SECONDS = 24 * 60 * 60;

function fingerprint(body) {
  return createHash('sha256').update(JSON.stringify(body ?? {})).digest('hex');
}

export function createIdempotency(getStore) {
  return async function idempotency(req, res, next) {
    const key = req.get('Idempotency-Key');
    if (!key) return next();
    if (!KEY_FORMAT.test(key)) return res.status(400).json({ error: 'Ungültiger Idempotency-Key' });

    const store = getStore();
    const storeKey = `idem:${req.tenantId}:${req.user.sub}:${req.method}:${req.baseUrl}:${key}`;
    const bodyHash = fingerprint(req.body);

    const claimed = await store.set(storeKey, JSON.stringify({ state: 'pending', bodyHash }), { NX: true, EX: PENDING_SECONDS });

    if (!claimed) {
      const existing = JSON.parse((await store.get(storeKey)) || '{}');
      if (existing.bodyHash && existing.bodyHash !== bodyHash) {
        return res.status(422).json({ error: 'Idempotency-Key wurde mit anderem Inhalt verwendet' });
      }
      if (existing.state === 'done') {
        res.set('Idempotent-Replay', 'true');
        return res.status(existing.status).json(existing.body);
      }
      return res.status(409).json({ error: 'Anfrage wird bereits verarbeitet' });
    }

    const sendJson = res.json.bind(res);
    res.json = body => {
      const record = res.statusCode < 500
        ? store.set(storeKey, JSON.stringify({ state: 'done', status: res.statusCode, body, bodyHash }), { EX: RESULT_SECONDS })
        : store.del(storeKey);
      record.catch(() => {});
      return sendJson(body);
    };
    res.on('close', () => {
      if (!res.writableFinished) store.del(storeKey).catch(() => {});
    });

    next();
  };
}
