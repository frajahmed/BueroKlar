import { Router } from 'express';
import { z } from 'zod';
import { withTenant } from '../lib/tenantDb.js';
import { recordAudit } from '../lib/audit.js';
import { toPage } from '../lib/page.js';
import { paginationSchema } from '../lib/schemas.js';
import { uuidParam, parsePagination } from '../middleware/validateParams.js';
import { idempotency } from '../middleware/idempotency.js';

export const employeesRouter = Router();
employeesRouter.param('id', uuidParam);

const employeeSchema = z.object({
  firstName:   z.string().min(1).max(100).trim(),
  lastName:    z.string().min(1).max(100).trim(),
  email:       z.string().email().toLowerCase().optional(),
  startDate:   z.iso.date(),
  salaryGross: z.number().positive().max(999_999),
  taxClass:    z.number().int().min(1).max(6),
  position:    z.string().max(200).trim().optional(),
  type:        z.enum(['fulltime', 'parttime', 'minijob']).optional(),
});

const payrollSchema = z.object({
  employeeId: z.string().uuid(),
  month:      z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  grossPay:   z.number().positive().max(999_999),
  netPay:     z.number().positive().max(999_999),
  taxes:      z.number().min(0).max(999_999),
  socialSec:  z.number().min(0).max(999_999),
  note:       z.string().max(500).trim().optional(),
});

const COLUMN_BY_FIELD = {
  firstName: 'first_name', lastName: 'last_name', email: 'email', startDate: 'start_date',
  salaryGross: 'salary_gross', taxClass: 'tax_class', position: 'position', type: 'employment_type',
};

// Die verschlüsselte IBAN gehört nie in eine Listen- oder Detailantwort.
const EMPLOYEE_COLUMNS = 'id, first_name, last_name, email, position, employment_type, salary_gross, tax_class, start_date, created_at, updated_at';

employeesRouter.get('/', parsePagination(paginationSchema), async (req, res) => {
  const { limit, offset } = req.page;
  const rows = await withTenant(req.tenantId, async tx => {
    const result = await tx.query(
      `SELECT ${EMPLOYEE_COLUMNS} FROM employees WHERE tenant_id = $1 AND deleted_at IS NULL
       ORDER BY last_name, first_name, id LIMIT $2 OFFSET $3`,
      [req.tenantId, limit + 1, offset],
    );
    return result.rows;
  });
  res.json(toPage(rows, req.page));
});

employeesRouter.get('/:id', async (req, res) => {
  const rows = await withTenant(req.tenantId, async tx => {
    const result = await tx.query(
      `SELECT ${EMPLOYEE_COLUMNS} FROM employees WHERE id = $1 AND tenant_id = $2 AND deleted_at IS NULL`,
      [req.params.id, req.tenantId],
    );
    return result.rows;
  });
  if (!rows.length) return res.status(404).json({ error: 'Nicht gefunden' });
  res.json(rows[0]);
});

employeesRouter.post('/', idempotency, async (req, res) => {
  const parsed = employeeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const { firstName, lastName, email, startDate, salaryGross, taxClass, position, type } = parsed.data;

  const employee = await withTenant(req.tenantId, async tx => {
    const inserted = await tx.query(
      `INSERT INTO employees (tenant_id, first_name, last_name, email, start_date, salary_gross, tax_class, position, employment_type)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING ${EMPLOYEE_COLUMNS}`,
      [req.tenantId, firstName, lastName, email ?? null, startDate, salaryGross, taxClass, position ?? null, type ?? null],
    );
    await recordAudit(tx, req, 'create', 'employee', inserted.rows[0].id);
    return inserted.rows[0];
  });

  res.status(201).json(employee);
});

employeesRouter.patch('/:id', async (req, res) => {
  const parsed = employeeSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const fields = parsed.data;
  if (!Object.keys(fields).length) return res.status(400).json({ error: 'Keine Felder angegeben' });

  const assignments = Object.keys(fields).map((field, index) => `${COLUMN_BY_FIELD[field]} = $${index + 1}`);
  const values = [...Object.values(fields), req.params.id, req.tenantId];

  const updated = await withTenant(req.tenantId, async tx => {
    const result = await tx.query(
      `UPDATE employees SET ${assignments.join(', ')}
       WHERE id = $${values.length - 1} AND tenant_id = $${values.length} AND deleted_at IS NULL
       RETURNING ${EMPLOYEE_COLUMNS}`,
      values,
    );
    if (result.rows.length) await recordAudit(tx, req, 'update', 'employee', req.params.id, { fields: Object.keys(fields) });
    return result.rows[0];
  });

  if (!updated) return res.status(404).json({ error: 'Nicht gefunden' });
  res.json(updated);
});

// Lohnunterlagen unterliegen Aufbewahrungsfristen: Mitarbeiter werden archiviert, nicht gelöscht.
employeesRouter.delete('/:id', async (req, res) => {
  const archived = await withTenant(req.tenantId, async tx => {
    const result = await tx.query(
      'UPDATE employees SET deleted_at = NOW() WHERE id = $1 AND tenant_id = $2 AND deleted_at IS NULL RETURNING id',
      [req.params.id, req.tenantId],
    );
    if (result.rows.length) await recordAudit(tx, req, 'cancel', 'employee', req.params.id);
    return result.rows.length > 0;
  });

  if (!archived) return res.status(404).json({ error: 'Nicht gefunden' });
  res.status(204).end();
});

employeesRouter.get('/:id/payrolls', async (req, res) => {
  const payrolls = await withTenant(req.tenantId, async tx => {
    const result = await tx.query(
      'SELECT * FROM payrolls WHERE employee_id = $1 AND tenant_id = $2 ORDER BY month DESC',
      [req.params.id, req.tenantId],
    );
    return result.rows;
  });
  res.json(payrolls);
});

employeesRouter.post('/payrolls', idempotency, async (req, res) => {
  const parsed = payrollSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const { employeeId, month, grossPay, netPay, taxes, socialSec, note } = parsed.data;

  const outcome = await withTenant(req.tenantId, async tx => {
    const employee = await tx.query(
      'SELECT id FROM employees WHERE id = $1 AND tenant_id = $2 AND deleted_at IS NULL',
      [employeeId, req.tenantId],
    );
    if (!employee.rows.length) return { forbidden: true };

    try {
      const inserted = await tx.query(
        `INSERT INTO payrolls (tenant_id, employee_id, month, gross_pay, net_pay, taxes, social_sec, note)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         RETURNING *`,
        [req.tenantId, employeeId, month, grossPay, netPay, taxes, socialSec, note ?? null],
      );
      await recordAudit(tx, req, 'create', 'payroll', inserted.rows[0].id, { employeeId, month });
      return { payroll: inserted.rows[0] };
    } catch (err) {
      if (err.code === '23505') return { duplicate: true };
      throw err;
    }
  });

  if (outcome.forbidden) return res.status(403).json({ error: 'Kein Zugriff' });
  if (outcome.duplicate) return res.status(409).json({ error: 'Für diesen Monat existiert bereits eine Abrechnung' });
  res.status(201).json(outcome.payroll);
});
