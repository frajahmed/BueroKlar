import { Router } from 'express';
import { z } from 'zod';
import { withTenant } from '../lib/tenantDb.js';
import { recordAudit } from '../lib/audit.js';
import { grossFromNet } from '../lib/money.js';
import { toPage } from '../lib/page.js';
import { paginationSchema, vatRateSchema } from '../lib/schemas.js';
import { uuidParam, parsePagination } from '../middleware/validateParams.js';
import { idempotency } from '../middleware/idempotency.js';

export const invoicesRouter = Router();
invoicesRouter.param('id', uuidParam);

const invoiceSchema = z.object({
  customer:    z.string().min(1).max(200).trim(),
  service:     z.string().min(1).max(500).trim(),
  net:         z.number().positive().max(9_999_999),
  vatRate:     vatRateSchema,
  paymentDays: z.number().int().min(0).max(365).default(14),
  date:        z.string().date().optional(),
});

const statusSchema = z.object({ status: z.enum(['open', 'paid', 'overdue', 'cancelled']) });

invoicesRouter.get('/', parsePagination(paginationSchema), async (req, res) => {
  const { limit, offset } = req.page;
  const rows = await withTenant(req.tenantId, async tx => {
    const result = await tx.query(
      'SELECT * FROM invoices WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3',
      [req.tenantId, limit + 1, offset],
    );
    return result.rows;
  });
  res.json(toPage(rows, req.page));
});

invoicesRouter.get('/:id', async (req, res) => {
  const rows = await withTenant(req.tenantId, async tx => {
    const result = await tx.query(
      'SELECT * FROM invoices WHERE id = $1 AND tenant_id = $2',
      [req.params.id, req.tenantId],
    );
    return result.rows;
  });
  if (!rows.length) return res.status(404).json({ error: 'Nicht gefunden' });
  res.json(rows[0]);
});

invoicesRouter.post('/', idempotency, async (req, res) => {
  const parsed = invoiceSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const { customer, service, net, vatRate, paymentDays, date } = parsed.data;
  const gross = grossFromNet(net, vatRate);

  const invoice = await withTenant(req.tenantId, async tx => {
    // Der Zähler wird in derselben Transaktion hochgezählt: keine doppelten Nummern, keine Lücken.
    const counter = await tx.query(
      `INSERT INTO invoice_counters (tenant_id, last_number) VALUES ($1, 1)
       ON CONFLICT (tenant_id) DO UPDATE SET last_number = invoice_counters.last_number + 1
       RETURNING last_number`,
      [req.tenantId],
    );
    const nr = `RE-${String(counter.rows[0].last_number).padStart(4, '0')}`;

    const inserted = await tx.query(
      `INSERT INTO invoices (tenant_id, nr, customer, service, net, vat_rate, gross, payment_days, date, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,COALESCE($9::date, CURRENT_DATE),'open')
       RETURNING *`,
      [req.tenantId, nr, customer, service, net, vatRate, gross, paymentDays, date ?? null],
    );
    await recordAudit(tx, req, 'create', 'invoice', inserted.rows[0].id, { nr, net, vatRate, gross });
    return inserted.rows[0];
  });

  res.status(201).json(invoice);
});

invoicesRouter.patch('/:id/status', async (req, res) => {
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Ungültiger Status' });

  const outcome = await withTenant(req.tenantId, async tx => {
    const current = await tx.query(
      'SELECT status FROM invoices WHERE id = $1 AND tenant_id = $2 FOR UPDATE',
      [req.params.id, req.tenantId],
    );
    if (!current.rows.length) return { notFound: true };
    if (current.rows[0].status === 'cancelled') return { locked: true };

    const updated = await tx.query(
      'UPDATE invoices SET status = $1 WHERE id = $2 AND tenant_id = $3 RETURNING *',
      [parsed.data.status, req.params.id, req.tenantId],
    );
    await recordAudit(tx, req, 'update', 'invoice', req.params.id, {
      status: { from: current.rows[0].status, to: parsed.data.status },
    });
    return { invoice: updated.rows[0] };
  });

  if (outcome.notFound) return res.status(404).json({ error: 'Nicht gefunden' });
  if (outcome.locked) return res.status(409).json({ error: 'Stornierte Rechnungen sind nicht änderbar' });
  res.json(outcome.invoice);
});
