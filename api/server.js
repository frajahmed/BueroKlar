import express from 'express';
import helmet from 'helmet';
import { db, redis } from './lib/clients.js';
import { limiter } from './lib/rateLimit.js';
import { errorHandler, reportError, requestContext } from './lib/errors.js';
import { authRouter } from './routes/auth.js';
import { invoicesRouter } from './routes/invoices.js';
import { receiptsRouter } from './routes/receipts.js';
import { usersRouter } from './routes/users.js';
import { employeesRouter } from './routes/employees.js';
import { requireAuth } from './middleware/requireAuth.js';
import { requireTenant } from './middleware/requireTenant.js';
import { requireRole } from './middleware/requireRole.js';

const app = express();
const PORT = Number(process.env.PORT ?? 3000);

app.set('trust proxy', 1);
app.use(requestContext);
// CSP übernimmt Nginx — hier nicht doppelt setzen.
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(express.json({ limit: '100kb' }));

// Liveness prüft nur den Prozess. Readiness prüft die Abhängigkeiten.
app.get('/api/health/live', (_req, res) => res.json({ ok: true, uptime: process.uptime() }));
app.get(['/api/health', '/api/health/ready'], async (_req, res) => {
  const dbOk = await db.query('SELECT 1').then(() => true).catch(() => false);
  const redisOk = await redis.ping().then(reply => reply === 'PONG').catch(() => false);
  res.status(dbOk && redisOk ? 200 : 503).json({ db: dbOk, redis: redisOk });
});

app.use('/api', limiter({
  name: 'global', windowMs: 60_000, limit: 300,
  message: { error: 'Zu viele Anfragen. Bitte warte einen Moment.' },
}));

const perUser = limiter({
  name: 'user', windowMs: 60_000, limit: 120,
  keyGenerator: req => req.user.sub,
  message: { error: 'Zu viele Anfragen. Bitte warte einen Moment.' },
});

app.use('/api/auth', authRouter);

// Wer was darf: Inhaber alles, Buchhalter Rechnungen und Belege, Mitarbeiter nur Belege.
// Steuerberater haben noch keinen Datenzugriff über die API (siehe docs/ROADMAP.md, Phase 1).
const secured = (...roles) => [requireAuth, perUser, requireTenant, requireRole(...roles)];

app.use('/api/invoices',  secured('inhaber', 'buch'), invoicesRouter);
app.use('/api/receipts',  secured('inhaber', 'buch', 'emp'), receiptsRouter);
app.use('/api/employees', secured('inhaber'), employeesRouter);
app.use('/api/users',     requireAuth, perUser, requireTenant, usersRouter);

app.use('/api', (_req, res) => res.status(404).json({ error: 'Nicht gefunden' }));
app.use(errorHandler);

const server = app.listen(PORT, () => console.log(JSON.stringify({ level: 'info', message: 'API ready', port: server.address().port })));

let shuttingDown = false;
async function shutdown(exitCode) {
  if (shuttingDown) return;
  shuttingDown = true;
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close();
  await Promise.allSettled([db.end(), redis.quit()]);
  process.exit(exitCode);
}

process.on('SIGTERM', () => shutdown(0));
process.on('SIGINT', () => shutdown(0));
process.on('unhandledRejection', err => { reportError(err, { source: 'unhandledRejection' }); shutdown(1); });
process.on('uncaughtException', err => { reportError(err, { source: 'uncaughtException' }); shutdown(1); });
