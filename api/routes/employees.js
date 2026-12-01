import { Router } from 'express';
import { z } from 'zod';
import { db } from '../server.js';

export const employeesRouter = Router();

const employeeSchema = z.object({
  firstName:    z.string().min(1).max(100).trim(),
  lastName:     z.string().min(1).max(100).trim(),
  email:        z.string().email().toLowerCase().optional(),
  startDate:    z.string().date(),
  salaryGross:  z.number().positive().max(999_999),
  taxClass:     z.number().int().min(1).max(6),
  position:     z.string().max(200).trim().optional(),
});

const payrollSchema = z.object({
  employeeId:  z.string().uuid(),
  month:       z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  grossPay:    z.number().positive().max(999_999),
  netPay:      z.number().positive().max(999_999),
  taxes:       z.number().min(0).max(999_999),
  socialSec:   z.number().min(0).max(999_999),
  note:        z.string().max(500).trim().optional(),
});

// ── Mitarbeiter ──────────────────────────────────────────────────────────────

employeesRouter.get('/', async (req, res) => {
  const result = await db.query(
    'SELECT * FROM employees WHERE tenant_id = $1 ORDER BY last_name, first_name',
    [req.tenantId],
  );
  res.json(result.rows);
});

employeesRouter.get('/:id', async (req, res) => {
  const result = await db.query(
    'SELECT * FROM employees WHERE id = $1 AND tenant_id = $2',
    [req.params.id, req.tenantId],
  );
  if (!result.rows.length) return res.status(404).json({ error: 'Nicht gefunden' });
  res.json(result.rows[0]);
});

employeesRouter.post('/', async (req, res) => {
  const parsed = employeeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.errors[0].message });

  const { firstName, lastName, email, startDate, salaryGross, taxClass, position } = parsed.data;

  const result = await db.query(`
    INSERT INTO employees
      (tenant_id, first_name, last_name, email, start_date, salary_gross, tax_class, position)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
    RETURNING *
  `, [req.tenantId, firstName, lastName, email || null, startDate, salaryGross, taxClass, position || null]);

  res.status(201).json(result.rows[0]);
});

employeesRouter.patch('/:id', async (req, res) => {
  const parsed = employeeSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.errors[0].message });

  const fields = parsed.data;
  if (!Object.keys(fields).length) return res.status(400).json({ error: 'Keine Felder angegeben' });

  // camelCase → snake_case für Spaltennamen
  const colMap = {
    firstName: 'first_name', lastName: 'last_name', startDate: 'start_date',
    salaryGross: 'salary_gross', taxClass: 'tax_class',
  };
  const cols = Object.keys(fields).map(k => colMap[k] || k);
  const setClauses = cols.map((c, i) => `${c} = $${i + 1}`).join(', ');
  const values = [...Object.values(fields), req.params.id, req.tenantId];

  const result = await db.query(
    `UPDATE employees SET ${setClauses}, updated_at = NOW()
     WHERE id = $${values.length - 1} AND tenant_id = $${values.length} RETURNING *`,
    values,
  );
  if (!result.rows.length) return res.status(404).json({ error: 'Nicht gefunden' });
  res.json(result.rows[0]);
});

employeesRouter.delete('/:id', async (req, res) => {
  const result = await db.query(
    'DELETE FROM employees WHERE id = $1 AND tenant_id = $2 RETURNING id',
    [req.params.id, req.tenantId],
  );
  if (!result.rows.length) return res.status(404).json({ error: 'Nicht gefunden' });
  res.status(204).end();
});

// ── Lohnabrechnung ───────────────────────────────────────────────────────────

employeesRouter.get('/:id/payrolls', async (req, res) => {
  // Zugehörigkeit zum Tenant prüfen, bevor Lohnabrechnungen ausgegeben werden
  const emp = await db.query(
    'SELECT id FROM employees WHERE id = $1 AND tenant_id = $2',
    [req.params.id, req.tenantId],
  );
  if (!emp.rows.length) return res.status(404).json({ error: 'Nicht gefunden' });

  const result = await db.query(
    'SELECT * FROM payrolls WHERE employee_id = $1 ORDER BY month DESC',
    [req.params.id],
  );
  res.json(result.rows);
});

employeesRouter.post('/payrolls', async (req, res) => {
  const parsed = payrollSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.errors[0].message });

  const { employeeId, month, grossPay, netPay, taxes, socialSec, note } = parsed.data;

  // Sicherstellen, dass der Mitarbeiter zum Tenant gehört
  const emp = await db.query(
    'SELECT id FROM employees WHERE id = $1 AND tenant_id = $2',
    [employeeId, req.tenantId],
  );
  if (!emp.rows.length) return res.status(403).json({ error: 'Kein Zugriff' });

  const result = await db.query(`
    INSERT INTO payrolls (employee_id, month, gross_pay, net_pay, taxes, social_sec, note)
    VALUES ($1,$2,$3,$4,$5,$6,$7)
    RETURNING *
  `, [employeeId, month, grossPay, netPay, taxes, socialSec, note || null]);

  res.status(201).json(result.rows[0]);
});
