import { Router } from 'express';
import { browserSession, clearRefreshCookie, readRefreshCookie, sendSession } from '../lib/browserSession.js';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { db, redis } from '../lib/clients.js';
import { logSecurityEvent, extractIp } from '../middleware/securityLog.js';
import { limiter } from '../lib/rateLimit.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../lib/tokens.js';

export const authRouter = Router();

const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS || '12');

const authLimiter = limiter({
  name: 'auth',
  windowMs: 15 * 60_000,
  limit: 5,
  skipSuccessfulRequests: true,
  message: { error: 'Zu viele Fehlversuche. Bitte später erneut versuchen.' },
});

authRouter.use(browserSession);

const refreshLimiter = limiter({ name: 'refresh', windowMs: 60_000, limit: 30 });

const registerSchema = z.object({
  email:    z.string().email().max(254).transform(s => s.toLowerCase().trim()),
  password: z.string().min(8).max(128)
              .refine(p => /[A-Z]/.test(p), 'Mindestens 1 Großbuchstabe')
              .refine(p => /[0-9]/.test(p), 'Mindestens 1 Zahl'),
  name:     z.string().min(1).max(100).trim(),
  role:     z.enum(['inhaber', 'emp', 'stb', 'buch']),
  branch:   z.string().max(50).optional(),
});

const loginSchema = z.object({
  email:    z.string().email().transform(s => s.toLowerCase().trim()),
  password: z.string().min(1).max(128),
});

authRouter.post('/register', authLimiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ requestId: req.id });

  const { email, password, name, role, branch } = parsed.data;

  const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
  // Gleiche Fehlermeldung wie bei ungültigem Login — kein User-Enumeration.
  if (existing.rows.length > 0) return res.status(400).json({ error: 'Registrierung fehlgeschlagen' });

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  let result;
  try {
    result = await db.query(`
      INSERT INTO users (email, password_hash, name, role, branch)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id, email, name, role, branch, tenant_id
    `, [email, passwordHash, name, role, branch || null]);
  } catch (err) {
    // Zwei gleichzeitige Registrierungen mit derselben E-Mail: gleiche Antwort wie oben.
    if (err.code === '23505') return res.status(400).json({ error: 'Registrierung fehlgeschlagen' });
    throw err;
  }

  const user = result.rows[0];
  const tokens = issueTokens(user);
  await storeRefreshToken(user.id, tokens.refreshToken);

  sendSession(req, res.status(201), safeUser(user), tokens);
});

authRouter.post('/login', authLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(401).json({ error: 'E-Mail oder Passwort falsch' });

  const { email, password } = parsed.data;

  const result = await db.query(
    'SELECT id, email, password_hash, name, role, branch, tenant_id, locked_until, failed_attempts FROM users WHERE email = $1',
    [email],
  );

  const user = result.rows[0];

  if (user?.locked_until && new Date(user.locked_until) > new Date()) {
    logSecurityEvent('login_blocked', { userId: user.id, tenantId: user.tenant_id, ip: extractIp(req), email });
    // Gleiche Antwort wie bei falschem Passwort, sonst verrät die Sperre, dass das Konto existiert.
    return res.status(401).json({ error: 'E-Mail oder Passwort falsch' });
  }

  // Hash läuft auch wenn user null ist — verhindert Timing-Angriff durch Early-Return.
  const dummyHash = '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMUMD/m2lX5vT.aBq2Dj1G1Fmy';
  const valid = await bcrypt.compare(password, user?.password_hash || dummyHash);

  if (!user || !valid) {
    if (user) {
      const updated = await db.query(`
        UPDATE users SET
          failed_attempts = failed_attempts + 1,
          locked_until = CASE WHEN failed_attempts + 1 >= 5
            THEN NOW() + INTERVAL '15 minutes' ELSE locked_until END
        WHERE id = $1
        RETURNING failed_attempts, locked_until
      `, [user.id]);
      const { failed_attempts, locked_until } = updated.rows[0];
      const eventType = locked_until ? 'account_locked' : 'login_fail';
      logSecurityEvent(eventType, { userId: user.id, tenantId: user.tenant_id, ip: extractIp(req), email, attemptCount: failed_attempts });
    } else {
      logSecurityEvent('login_fail_unknown', { ip: extractIp(req), email });
    }
    return res.status(401).json({ error: 'E-Mail oder Passwort falsch' });
  }

  await db.query(
    'UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login = NOW() WHERE id = $1',
    [user.id],
  );
  logSecurityEvent('login_ok', { userId: user.id, tenantId: user.tenant_id, ip: extractIp(req) });

  const tokens = issueTokens(user);
  await storeRefreshToken(user.id, tokens.refreshToken);
  sendSession(req, res, safeUser(user), tokens);
});

authRouter.post('/refresh', refreshLimiter, async (req, res) => {
  const refreshToken = req.browserSession ? readRefreshCookie(req) : req.body?.refreshToken;
  if (typeof refreshToken !== 'string') return res.status(401).json({ error: 'Kein Refresh-Token' });

  const payload = tryVerifyRefreshToken(refreshToken);
  if (!payload) return res.status(401).json({ requestId: req.id });

  const stored = await redis.get(`refresh:${payload.sub}`);
  if (stored !== refreshToken) return res.status(401).json({ error: 'Token ungültig oder abgelaufen' });

  const result = await db.query(
    'SELECT id, email, name, role, branch, tenant_id FROM users WHERE id = $1',
    [payload.sub],
  );
  if (!result.rows.length) return res.status(401).json({ error: 'Nutzer nicht gefunden' });

  const user = result.rows[0];
  const tokens = issueTokens(user);
  const rotated = await redis.eval(
    "if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end return redis.call('SET', KEYS[1], ARGV[2], 'KEEPTTL') and 1",
    { keys: [`refresh:${user.id}`], arguments: [refreshToken, tokens.refreshToken] },
  );
  if (!rotated) return res.status(401).json({ requestId: req.id });
  sendSession(req, res, safeUser(user), tokens);
});

authRouter.post('/logout', async (req, res) => {
  const refreshToken = req.browserSession ? readRefreshCookie(req) : req.body?.refreshToken;
  if (typeof refreshToken === 'string') {
    const payload = tryVerifyRefreshToken(refreshToken);
    if (payload) {
      await redis.eval(
        "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0",
        { keys: [`refresh:${payload.sub}`], arguments: [refreshToken] },
      );
    }
  }
  if (req.browserSession) clearRefreshCookie(res);
  res.json({ ok: true });
});

function tryVerifyRefreshToken(token) {
  try {
    return verifyRefreshToken(token);
  } catch {
    return null;
  }
}

function issueTokens(user) {
  return { accessToken: signAccessToken(user), refreshToken: signRefreshToken(user) };
}

function storeRefreshToken(userId, token) {
  return redis.set(`refresh:${userId}`, token, { EX: 7 * 24 * 60 * 60 });
}

function safeUser(user) {
  const { password_hash, failed_attempts, locked_until, ...safe } = user;
  return safe;
}
