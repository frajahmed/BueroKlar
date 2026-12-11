BEGIN;
SET LOCAL ROLE bk_app;

SELECT set_config('app.current_tenant', '00000000-0000-0000-0000-000000000001', true);
INSERT INTO invoices (tenant_id, nr, customer, service, net, vat_rate, gross)
VALUES ('00000000-0000-0000-0000-000000000001', 'RE-0001', 'A', 'Service', 100, 19, 119);
INSERT INTO receipts (tenant_id, vendor, category, amount, vat_rate, net)
VALUES ('00000000-0000-0000-0000-000000000001', 'A', 'Bürobedarf', 119, 19, 100);
INSERT INTO employees (tenant_id, first_name, last_name, salary_gross, tax_class, start_date, employment_type)
VALUES ('00000000-0000-0000-0000-000000000001', 'A', 'Name', 1000, 1, CURRENT_DATE, 'minijob');

SELECT set_config('app.current_tenant', '00000000-0000-0000-0000-000000000002', true);
INSERT INTO invoices (tenant_id, nr, customer, service, net, vat_rate, gross)
VALUES ('00000000-0000-0000-0000-000000000002', 'RE-0001', 'B', 'Service', 100, 19, 119);
INSERT INTO receipts (tenant_id, vendor, category, amount, vat_rate, net)
VALUES ('00000000-0000-0000-0000-000000000002', 'B', 'Bürobedarf', 119, 19, 100);
INSERT INTO employees (tenant_id, first_name, last_name, salary_gross, tax_class, start_date, employment_type)
VALUES ('00000000-0000-0000-0000-000000000002', 'B', 'Name', 1000, 1, CURRENT_DATE, 'parttime');

DO $$
BEGIN
  IF (SELECT array_agg(customer) FROM invoices) IS DISTINCT FROM ARRAY['B']
    OR (SELECT array_agg(vendor) FROM receipts) IS DISTINCT FROM ARRAY['B']
    OR (SELECT array_agg(first_name) FROM employees) IS DISTINCT FROM ARRAY['B']
  THEN
    RAISE EXCEPTION 'The app role must see only tenant B';
  END IF;
END;
$$;

SELECT set_config('app.current_tenant', '', true);
DO $$
BEGIN
  IF EXISTS (SELECT FROM invoices) OR EXISTS (SELECT FROM receipts) OR EXISTS (SELECT FROM employees) THEN
    RAISE EXCEPTION 'The app role must see no records without a tenant';
  END IF;
END;
$$;
ROLLBACK;
