import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { db, redis } from '../server.js';

export const authRouter = Router();

const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS || '12');

// Strengeres Rate Limit nur für Login/Register: 5 Versuche pro 15 Minuten
const authLimiter = rateLimit({
  windowMs: 15 * 60_000,
  max: 5,
  skipSuccessfulRequests: true, // nur Fehlschläge zählen
  message: { error: 'Zu viele Fehlversuche. Konto für 15 Minuten gesperrt.' },
});

// Eingabe-Schemas mit Zod validieren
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

// ── POST /api/auth/register ───────────────────────────────────────────────────
authRouter.post('/register', authLimiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.errors[0].message });
  }

  const { email, password, name, role, branch } = parsed.data;

  // E-Mail bereits registriert? — gleiche Fehlermeldung wie "nicht gefunden"
  // verhindert User-Enumeration (Angreifer kann nicht herausfinden welche E-Mails existieren)
  const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
  if (existing.rows.length > 0) {
    return res.status(400).json({ error: 'Registrierung fehlgeschlagen' });
  }

  // Passwort hashen — bcrypt mit konfigurierbaren Rounds (Standard: 12)
  // Einweg-Hash: aus dem Hash kann das Passwort NICHT zurückgewonnen werden
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  // tenantId: UUID aus der Datenbank — garantiert einmalig
  const result = await db.query(`
    INSERT INTO users (email, password_hash, name, role, branch)
    VALUES ($1, $2, $3, $4, $5)
    RETURNING id, email, name, role, branch, tenant_id
  `, [email, passwordHash, name, role, branch || null]);

  const user = result.rows[0];
  const tokens = _issueTokens(user);
  await _storeRefreshToken(user.id, tokens.refreshToken);

  res.status(201).json({ user: _safeUser(user), ...tokens });
});

// ── POST /api/auth/login ──────────────────────────────────────────────────────
authRouter.post('/login', authLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    // Gleiche Fehlermeldung wie "nicht gefunden" — User-Enumeration verhindern
    return res.status(401).json({ error: 'E-Mail oder Passwort falsch' });
  }

  const { email, password } = parsed.data;

  const result = await db.query(
    'SELECT id, email, password_hash, name, role, branch, tenant_id, locked_until FROM users WHERE email = $1',
    [email],
  );

  const user = result.rows[0];

  // Konto gesperrt?
  if (user?.locked_until && new Date(user.locked_until) > new Date()) {
    const remaining = Math.ceil((new Date(user.locked_until) - Date.now()) / 60_000);
    return res.status(403).json({ error: `Konto gesperrt für noch ${remaining} Minute(n)` });
  }

  // bcrypt.compare läuft auch wenn user null ist (Timing-Schutz)
  const dummyHash = '$2b$12$invalidhashfortimingnnnnnnnnnnnnnnnnnnnnnnn';
  const hashToCheck = user?.password_hash || dummyHash;
  const valid = await bcrypt.compare(password, hashToCheck);

  if (!user || !valid) {
    // Fehlversuch zählen
    if (user) {
      await db.query(`
        UPDATE users SET
          failed_attempts = failed_attempts + 1,
          locked_until = CASE WHEN failed_attempts + 1 >= 5
            THEN NOW() + INTERVAL '15 minutes' ELSE locked_until END
        WHERE id = $1
      `, [user.id]);
    }
    return res.status(401).json({ error: 'E-Mail oder Passwort falsch' });
  }

  // Fehlversuche zurücksetzen
  await db.query(
    'UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login = NOW() WHERE id = $1',
    [user.id],
  );

  const tokens = _issueTokens(user);
  await _storeRefreshToken(user.id, tokens.refreshToken);

  res.json({ user: _safeUser(user), ...tokens });
});

// ── POST /api/auth/refresh ────────────────────────────────────────────────────
authRouter.post('/refresh', async (req, res) => {
  const { refreshToken } = req.body;
  if (!refreshToken) return res.status(401).json({ error: 'Kein Refresh-Token' });

  let payload;
  try {
    payload = jwt.verify(refreshToken, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Ungültiger Token' });
  }

  // Prüfen ob Token in Redis noch gültig (nicht ausgeloggt)
  const stored = await redis.get(`refresh:${payload.sub}`);
  if (stored !== refreshToken) {
    return res.status(401).json({ error: 'Token ungültig oder abgelaufen' });
  }

  const result = await db.query(
    'SELECT id, email, name, role, branch, tenant_id FROM users WHERE id = $1',
    [payload.sub],
  );
  if (!result.rows.length) return res.status(401).json({ error: 'Nutzer nicht gefunden' });

  const user = result.rows[0];
  const tokens = _issueTokens(user);
  await _storeRefreshToken(user.id, tokens.refreshToken);

  res.json({ user: _safeUser(user), ...tokens });
});

// ── POST /api/auth/logout ─────────────────────────────────────────────────────
authRouter.post('/logout', async (req, res) => {
  const { refreshToken } = req.body;
  if (refreshToken) {
    try {
      const payload = jwt.verify(refreshToken, process.env.JWT_SECRET);
      await redis.del(`refresh:${payload.sub}`);
    } catch { /* Token bereits abgelaufen — OK */ }
  }
  res.json({ ok: true });
});

// ── Hilfsfunktionen ───────────────────────────────────────────────────────────

function _issueTokens(user) {
  const payload = {
    sub:      user.id,
    email:    user.email,
    role:     user.role,
    tenantId: user.tenant_id,
  };

  const accessToken = jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '15m',
  });

  const refreshToken = jwt.sign(
    { sub: user.id },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' },
  );

  return { accessToken, refreshToken };
}

async function _storeRefreshToken(userId, token) {
  // Refresh-Token in Redis speichern — TTL: 7 Tage
  await redis.set(`refresh:${userId}`, token, { EX: 7 * 24 * 60 * 60 });
}

function _safeUser(user) {
  // Passwort-Hash niemals an den Client senden
  const { password_hash, failed_attempts, locked_until, ...safe } = user;
  return safe;
}
