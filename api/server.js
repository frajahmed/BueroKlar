import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { createClient } from 'redis';
import pg from 'pg';
import { authRouter } from './routes/auth.js';
import { invoicesRouter } from './routes/invoices.js';
import { receiptsRouter } from './routes/receipts.js';
import { usersRouter } from './routes/users.js';
import { employeesRouter } from './routes/employees.js';
import { scanRouter } from './routes/scan.js';
import { requireAuth } from './middleware/requireAuth.js';
import { requireTenant } from './middleware/requireTenant.js';

const app = express();
const PORT = process.env.PORT || 3000;

export const db = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 2_000,
});

export const redis = createClient({ url: process.env.REDIS_URL });
await redis.connect();

// CSP übernimmt Nginx — hier nicht doppelt setzen.
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(express.json({ limit: '1mb' }));
app.use(rateLimit({
  windowMs: 60_000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Zu viele Anfragen. Bitte warte einen Moment.' },
}));
app.set('trust proxy', 1);

app.get('/api/health', async (_req, res) => {
  const dbOk = await db.query('SELECT 1').then(() => true).catch(() => false);
  const redisOk = await redis.ping().then(r => r === 'PONG').catch(() => false);
  res.status(dbOk && redisOk ? 200 : 503).json({ db: dbOk, redis: redisOk, uptime: process.uptime() });
});

app.use('/api/auth', authRouter);
app.use('/api/invoices',  requireAuth, requireTenant, invoicesRouter);
app.use('/api/receipts',  requireAuth, requireTenant, receiptsRouter);
app.use('/api/users',     requireAuth, requireTenant, usersRouter);
app.use('/api/employees', requireAuth, requireTenant, employeesRouter);
// Scan-Route braucht größeres Body-Limit für Base64-Bilder
app.use('/api/scan', requireAuth, express.json({ limit: '15mb' }), scanRouter);

app.use('/api', (_req, res) => res.status(404).json({ error: 'Nicht gefunden' }));

app.use((err, _req, res, _next) => {
  console.error(err);
  // Stack-Trace niemals nach draußen geben.
  res.status(err.status || 500).json({
    error: process.env.NODE_ENV === 'production' ? 'Interner Fehler' : err.message,
  });
});

app.listen(PORT, () => console.log(`API :${PORT}`));
