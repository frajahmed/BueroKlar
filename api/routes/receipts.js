import { Router } from 'express';
import { z } from 'zod';
import { db } from '../server.js';

export const receiptsRouter = Router();

const receiptSchema = z.object({
  vendor:    z.string().min(1).max(200).trim(),
  category:  z.string().min(1).max(100).trim(),
  amount:    z.number().positive().max(9_999_999),
  vatRate:   z.enum([0, 7, 19]),
  date:      z.string().date().optional(),
  note:      z.string().max(500).trim().optional(),
});

receiptsRouter.get('/', async (req, res) => {
  const result = await db.query(
    'SELECT * FROM receipts WHERE tenant_id = $1 ORDER BY date DESC, created_at DESC',
    [req.tenantId],
  );
  res.json(result.rows);
});

receiptsRouter.get('/:id', async (req, res) => {
  const result = await db.query(
    'SELECT * FROM receipts WHERE id = $1 AND tenant_id = $2',
    [req.params.id, req.tenantId],
  );
  if (!result.rows.length) return res.status(404).json({ error: 'Nicht gefunden' });
  res.json(result.rows[0]);
});

receiptsRouter.post('/', async (req, res) => {
  const parsed = receiptSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.errors[0].message });

  const { vendor, category, amount, vatRate, date, note } = parsed.data;
  const net = +(amount / (1 + vatRate / 100)).toFixed(2);

  const result = await db.query(`
    INSERT INTO receipts (tenant_id, vendor, category, amount, vat_rate, net, date, note)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
    RETURNING *
  `, [req.tenantId, vendor, category, amount, vatRate, net,
      date || new Date().toISOString().split('T')[0], note || null]);

  res.status(201).json(result.rows[0]);
});

receiptsRouter.patch('/:id', async (req, res) => {
  const parsed = receiptSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.errors[0].message });

  const fields = parsed.data;
  if (!Object.keys(fields).length) return res.status(400).json({ error: 'Keine Felder angegeben' });

  const setClauses = Object.keys(fields).map((k, i) => `${k} = $${i + 1}`);
  setClauses.push(`updated_at = NOW()`);
  const values = [...Object.values(fields), req.params.id, req.tenantId];

  const result = await db.query(
    `UPDATE receipts SET ${setClauses.join(', ')} WHERE id = $${values.length - 1} AND tenant_id = $${values.length} RETURNING *`,
    values,
  );
  if (!result.rows.length) return res.status(404).json({ error: 'Nicht gefunden' });
  res.json(result.rows[0]);
});

receiptsRouter.delete('/:id', async (req, res) => {
  const result = await db.query(
    'DELETE FROM receipts WHERE id = $1 AND tenant_id = $2 RETURNING id',
    [req.params.id, req.tenantId],
  );
  if (!result.rows.length) return res.status(404).json({ error: 'Nicht gefunden' });
  res.status(204).end();
});
