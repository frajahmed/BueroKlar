import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcrypt';
import { db, redis } from '../lib/clients.js';
import { requireRole } from '../middleware/requireRole.js';

export const usersRouter = Router();

const profileSchema = z.object({
  name:  z.string().min(1).max(200).trim().optional(),
  email: z.string().email().toLowerCase().optional(),
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword:     z.string().min(10).max(200),
});

function safeUser(u) {
  const { password_hash, failed_attempts, locked_until, ...rest } = u;
  return rest;
}

// Eigenes Profil lesen
usersRouter.get('/me', async (req, res) => {
  const result = await db.query('SELECT * FROM users WHERE id = $1', [req.user.sub]);
  if (!result.rows.length) return res.status(404).json({ error: 'Nicht gefunden' });
  res.json(safeUser(result.rows[0]));
});

// Profil aktualisieren
usersRouter.patch('/me', async (req, res) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.errors[0].message });

  const fields = parsed.data;
  if (!Object.keys(fields).length) return res.status(400).json({ error: 'Keine Felder angegeben' });

  if (fields.email) {
    const existing = await db.query(
      'SELECT id FROM users WHERE email = $1 AND id <> $2',
      [fields.email, req.user.sub],
    );
    // Gleiche Fehlermeldung bei belegter E-Mail — keine User-Enumeration via Profil
    if (existing.rows.length) return res.status(409).json({ error: 'Diese E-Mail ist bereits vergeben' });
  }

  const cols = Object.keys(fields);
  const setClauses = cols.map((k, i) => `${k} = $${i + 1}`).join(', ');
  const values = [...Object.values(fields), req.user.sub];

  const result = await db.query(
    `UPDATE users SET ${setClauses}, updated_at = NOW() WHERE id = $${values.length} RETURNING *`,
    values,
  );
  res.json(safeUser(result.rows[0]));
});

// Passwort ändern
usersRouter.post('/me/password', async (req, res) => {
  const parsed = passwordSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.errors[0].message });

  const { currentPassword, newPassword } = parsed.data;

  const result = await db.query('SELECT * FROM users WHERE id = $1', [req.user.sub]);
  const user = result.rows[0];

  const ok = await bcrypt.compare(currentPassword, user.password_hash);
  if (!ok) return res.status(403).json({ error: 'Aktuelles Passwort falsch' });

  const hash = await bcrypt.hash(newPassword, 12);
  await db.query(
    'UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2',
    [hash, req.user.sub],
  );
  // Nach einem Passwortwechsel müssen alte Sitzungen ungültig werden.
  await redis.del(`refresh:${req.user.sub}`);
  res.json({ ok: true });
});

// Steuerberater: Mandantenliste (nur zugewiesene)
usersRouter.get('/clients', async (req, res) => {
  if (req.user.role !== 'stb') return res.status(403).json({ error: 'Kein Zugriff' });

  const result = await db.query(`
    SELECT u.id, u.name, u.email, u.tenant_id, u.created_at
    FROM users u
    INNER JOIN stb_assignments sa ON sa.tenant_id = u.tenant_id
    WHERE sa.stb_user_id = $1
    ORDER BY u.name
  `, [req.user.sub]);

  res.json(result.rows);
});

// Admin: alle Benutzer des eigenen Tenants
usersRouter.get('/', requireRole('inhaber'), async (req, res) => {
  const result = await db.query(
    'SELECT id, name, email, role, created_at FROM users WHERE tenant_id = $1 ORDER BY created_at',
    [req.tenantId],
  );
  res.json(result.rows);
});
