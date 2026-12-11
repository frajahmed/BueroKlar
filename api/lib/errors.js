import { randomUUID } from 'node:crypto';

const REQUEST_ID_FORMAT = /^[A-Za-z0-9-]{8,64}$/;

let sentry = null;
if (process.env.SENTRY_DSN) {
  sentry = await import('@sentry/node')
    .then(module => {
      module.init({ dsn: process.env.SENTRY_DSN, environment: process.env.NODE_ENV });
      return module;
    })
    .catch(() => null);
}

export function reportError(err, context = {}) {
  console.error(JSON.stringify({
    level: 'error',
    message: err?.message,
    code: err?.code,
    stack: err?.stack,
    ...context,
  }));
  sentry?.captureException(err, { extra: context });
}

export function requestContext(req, res, next) {
  const incoming = req.get('X-Request-Id');
  req.id = REQUEST_ID_FORMAT.test(incoming || '') ? incoming : randomUUID();
  res.set('X-Request-Id', req.id);
  const json = res.json.bind(res);
  res.json = body => json(res.statusCode >= 400 ? { requestId: req.id } : body);

  const startedAt = process.hrtime.bigint();
  res.on('finish', () => {
    console.log(JSON.stringify({
      level: 'info',
      requestId: req.id,
      method: req.method,
      path: req.originalUrl.split('?')[0],
      status: res.statusCode,
      ms: Number((process.hrtime.bigint() - startedAt) / 1_000_000n),
      userId: req.user?.sub,
      tenantId: req.tenantId,
    }));
  });
  next();
}

const POSTGRES_STATUS = {
  '22P02': 400,
  '23505': 409,
  '23514': 400,
};

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  const status = POSTGRES_STATUS[err.code] ?? err.status ?? 500;

  if (status >= 500) {
    reportError(err, { requestId: req.id, method: req.method, path: req.originalUrl.split('?')[0], userId: req.user?.sub, tenantId: req.tenantId });
  }

  res.status(status).json({ requestId: req.id });
}
