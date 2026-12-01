import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { createClient } from 'redis';
import pg from 'pg';
import { authRouter } from './routes/auth.js';
import { invoicesRouter } from './routes/invoices.js';
import { receiptsRouter } from './routes/receipts.js';
import { usersRouter } from './routes/users.js';
import { requireAuth } from './middleware/requireAuth.js';
import { requireTenant } from './middleware/requireTenant.js';

const app = express();
const PORT = process.env.PORT || 3000;

// ── Datenbank-Verbindungen ────────────────────────────────────────────────────
export const db = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 2_000,
});

export const redis = createClient({ url: process.env.REDIS_URL });
await redis.connect();

// ── Middleware ────────────────────────────────────────────────────────────────

// Helmet setzt sichere HTTP-Header automatisch
app.use(helmet({
  contentSecurityPolicy: false, // CSP übernimmt Nginx
  crossOriginEmbedderPolicy: false,
}));

// JSON-Body-Parser mit Größenlimit
app.use(express.json({ limit: '1mb' }));

// Globales Rate Limit: 100 Anfragen pro Minute pro IP
app.use(rateLimit({
  windowMs: 60_000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Zu viele Anfragen. Bitte warte einen Moment.' },
}));

// Vertrauenswürdiger Proxy (Nginx)
app.set('trust proxy', 1);

// ── Health Check ──────────────────────────────────────────────────────────────
app.get('/api/health', async (_req, res) => {
  const dbOk = await db.query('SELECT 1').then(() => true).catch(() => false);
  const redisOk = await redis.ping().then(r => r === 'PONG').catch(() => false);
  const status = dbOk && redisOk ? 200 : 503;
  res.status(status).json({ db: dbOk, redis: redisOk, uptime: process.uptime() });
});

// ── Routen ────────────────────────────────────────────────────────────────────

// Öffentliche Routen (kein Auth nötig)
app.use('/api/auth', authRouter);

// Geschützte Routen — requireAuth prüft JWT, requireTenant stellt tenantId sicher
app.use('/api/invoices', requireAuth, requireTenant, invoicesRouter);
app.use('/api/receipts', requireAuth, requireTenant, receiptsRouter);
app.use('/api/users',    requireAuth, requireTenant, usersRouter);

// 404 für unbekannte API-Routen
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Nicht gefunden' });
});

// Globaler Fehlerhandler — gibt nie den internen Stack-Trace nach draußen
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({
    error: process.env.NODE_ENV === 'production' ? 'Interner Fehler' : err.message,
  });
});

app.listen(PORT, () => console.log(`BüroKlar API läuft auf Port ${PORT}`));
