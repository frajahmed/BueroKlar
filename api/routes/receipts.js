import { Router } from 'express';
import { z } from 'zod';
import { withTenant } from '../lib/tenantDb.js';
import { recordAudit } from '../lib/audit.js';
import { netFromGross } from '../lib/money.js';
import { toPage } from '../lib/page.js';
import { paginationSchema, vatRateSchema } from '../lib/schemas.js';
import { uuidParam, parsePagination } from '../middleware/validateParams.js';
import { idempotency } from '../middleware/idempotency.js';

export const receiptsRouter = Router();
receiptsRouter.param('id', uuidParam);

const receiptSchema = z.object({
  vendor:   z.string().min(1).max(200).trim(),
  category: z.string().min(1).max(100).trim(),
  amount:   z.number().positive().max(9_999_999),
  vatRate:  vatRateSchema,
  date:     z.string().date().optional(),
  note:     z.string().max(500).trim().optional(),
});

const COLUMN_BY_FIELD = {
  vendor: 'vendor', category: 'category', amount: 'amount',
  vatRate: 'vat_rate', date: 'date', note: 'note',
};

receiptsRouter.get('/', parsePagination(paginationSchema), async (req, res) => {
  const { limit, offset } = req.page;
  const rows = await withTenant(req.tenantId, async tx => {
    const result = await tx.query(
      `SELECT * FROM receipts WHERE tenant_id = $1 AND deleted_at IS NULL
       ORDER BY date DESC, created_at DESC LIMIT $2 OFFSET $3`,
      [req.tenantId, limit + 1, offset],
    );
    return result.rows;
  });
  res.json(toPage(rows, req.page));
});

receiptsRouter.get('/:id', async (req, res) => {
  const rows = await withTenant(req.tenantId, async tx => {
    const result = await tx.query(
      'SELECT * FROM receipts WHERE id = $1 AND tenant_id = $2 AND deleted_at IS NULL',
      [req.params.id, req.tenantId],
    );
    return result.rows;
  });
  if (!rows.length) return res.status(404).json({ error: 'Nicht gefunden' });
  res.json(rows[0]);
});

receiptsRouter.post('/', idempotency, async (req, res) => {
  const parsed = receiptSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const { vendor, category, amount, vatRate, date, note } = parsed.data;
  const net = netFromGross(amount, vatRate);

  const receipt = await withTenant(req.tenantId, async tx => {
    const inserted = await tx.query(
      `INSERT INTO receipts (tenant_id, vendor, category, amount, vat_rate, net, date, note)
       VALUES ($1,$2,$3,$4,$5,$6,COALESCE($7::date, CURRENT_DATE),$8)
       RETURNING *`,
      [req.tenantId, vendor, category, amount, vatRate, net, date ?? null, note ?? null],
    );
    await recordAudit(tx, req, 'create', 'receipt', inserted.rows[0].id, { vendor, amount, vatRate });
    return inserted.rows[0];
  });

  res.status(201).json(receipt);
});

receiptsRouter.patch('/:id', async (req, res) => {
  const parsed = receiptSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const fields = parsed.data;
  if (!Object.keys(fields).length) return res.status(400).json({ error: 'Keine Felder angegeben' });

  const updated = await withTenant(req.tenantId, async tx => {
    const current = await tx.query(
      'SELECT amount, vat_rate FROM receipts WHERE id = $1 AND tenant_id = $2 AND deleted_at IS NULL FOR UPDATE',
      [req.params.id, req.tenantId],
    );
    if (!current.rows.length) return null;

    const assignments = Object.keys(fields).map((field, index) => `${COLUMN_BY_FIELD[field]} = $${index + 1}`);
    const values = Object.values(fields);

    if ('amount' in fields || 'vatRate' in fields) {
      const amount = fields.amount ?? Number(current.rows[0].amount);
      const vatRate = fields.vatRate ?? current.rows[0].vat_rate;
      values.push(netFromGross(amount, vatRate));
      assignments.push(`net = $${values.length}`);
    }

    values.push(req.params.id, req.tenantId);
    const result = await tx.query(
      `UPDATE receipts SET ${assignments.join(', ')}
       WHERE id = $${values.length - 1} AND tenant_id = $${values.length} RETURNING *`,
      values,
    );
    await recordAudit(tx, req, 'update', 'receipt', req.params.id, fields);
    return result.rows[0];
  });

  if (!updated) return res.status(404).json({ error: 'Nicht gefunden' });
  res.json(updated);
});

// GoBD: Belege werden storniert (deleted_at), nie physisch gelöscht.
receiptsRouter.delete('/:id', async (req, res) => {
  const cancelled = await withTenant(req.tenantId, async tx => {
    const result = await tx.query(
      'UPDATE receipts SET deleted_at = NOW() WHERE id = $1 AND tenant_id = $2 AND deleted_at IS NULL RETURNING id',
      [req.params.id, req.tenantId],
    );
    if (result.rows.length) await recordAudit(tx, req, 'cancel', 'receipt', req.params.id);
    return result.rows.length > 0;
  });

  if (!cancelled) return res.status(404).json({ error: 'Nicht gefunden' });
  res.status(204).end();
});
