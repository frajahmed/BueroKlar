import { Router } from 'express';
import { z } from 'zod';
import { db } from '../server.js';
import { assertTenantAccess } from '../middleware/requireTenant.js';

export const invoicesRouter = Router();

const invoiceSchema = z.object({
  customer:    z.string().min(1).max(200).trim(),
  service:     z.string().min(1).max(500).trim(),
  net:         z.number().positive().max(9_999_999),
  vatRate:     z.enum([0, 7, 19]),
  paymentDays: z.number().int().min(0).max(365).default(14),
  date:        z.string().date().optional(),
});

// GET /api/invoices — alle Rechnungen des eigenen Mandanten
invoicesRouter.get('/', async (req, res) => {
  const result = await db.query(
    // Parametrisierte Query — kein SQL-Injection möglich
    'SELECT * FROM invoices WHERE tenant_id = $1 ORDER BY created_at DESC',
    [req.tenantId],
  );
  res.json(result.rows);
});

// GET /api/invoices/:id — eine Rechnung (nur eigener Mandant)
invoicesRouter.get('/:id', async (req, res) => {
  const result = await db.query(
    'SELECT * FROM invoices WHERE id = $1 AND tenant_id = $2',
    [req.params.id, req.tenantId],
  );
  if (!result.rows.length) return res.status(404).json({ error: 'Nicht gefunden' });
  res.json(result.rows[0]);
});

// POST /api/invoices — neue Rechnung erstellen
invoicesRouter.post('/', async (req, res) => {
  const parsed = invoiceSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.errors[0].message });
  }

  const { customer, service, net, vatRate, paymentDays, date } = parsed.data;
  const gross = net * (1 + vatRate / 100);

  // Nächste Rechnungsnummer für diesen Mandanten
  const countRes = await db.query(
    'SELECT COUNT(*) FROM invoices WHERE tenant_id = $1',
    [req.tenantId],
  );
  const nr = `RE-${String(parseInt(countRes.rows[0].count) + 1).padStart(4, '0')}`;

  const result = await db.query(`
    INSERT INTO invoices (tenant_id, nr, customer, service, net, vat_rate, gross, payment_days, date, status)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'open')
    RETURNING *
  `, [req.tenantId, nr, customer, service, net, vatRate, gross, paymentDays, date || new Date().toISOString().split('T')[0]]);

  res.status(201).json(result.rows[0]);
});

// PATCH /api/invoices/:id/status — Status ändern (bezahlt, storniert)
invoicesRouter.patch('/:id/status', async (req, res) => {
  const { status } = req.body;
  if (!['open', 'paid', 'overdue', 'cancelled'].includes(status)) {
    return res.status(400).json({ error: 'Ungültiger Status' });
  }

  const result = await db.query(
    'UPDATE invoices SET status = $1, updated_at = NOW() WHERE id = $2 AND tenant_id = $3 RETURNING *',
    [status, req.params.id, req.tenantId],
  );
  if (!result.rows.length) return res.status(404).json({ error: 'Nicht gefunden' });
  res.json(result.rows[0]);
});
