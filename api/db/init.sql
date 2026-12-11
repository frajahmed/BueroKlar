-- BüroKlar Datenbankschema
-- PostgreSQL 16

-- UUID-Erweiterung für sichere, nicht-rateable IDs
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ── Benutzer ──────────────────────────────────────────────────────────────────
CREATE TABLE users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email           TEXT NOT NULL UNIQUE,

  -- Einweg-Hash (bcrypt, 12 Rounds) — niemals Klartext-Passwort speichern
  -- Format: $2b$12$<22 Zeichen Salt><31 Zeichen Hash>
  password_hash   TEXT NOT NULL,

  name            TEXT NOT NULL,
  role            TEXT NOT NULL CHECK (role IN ('inhaber','emp','stb','buch')),
  branch          TEXT,

  -- tenant_id: eindeutige ID pro Unternehmen/Mandant
  -- Alle Datensätze eines Nutzers sind an diese ID gebunden
  tenant_id       UUID NOT NULL DEFAULT gen_random_uuid(),

  -- Brute-Force-Schutz
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until    TIMESTAMPTZ,

  last_login      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_users_email     ON users(email);
CREATE INDEX idx_users_tenant_id ON users(tenant_id);

-- ── Steuerberater-Zuweisung ───────────────────────────────────────────────────
-- Ein Steuerberater sieht NUR die hier explizit zugewiesenen Mandanten.
-- Kein Steuerberater hat globalen Zugriff auf alle Mandanten.
CREATE TABLE stb_assignments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stb_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id   UUID NOT NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(stb_user_id, tenant_id)
);

CREATE INDEX idx_stb_assignments_stb ON stb_assignments(stb_user_id);

-- ── Rechnungen ────────────────────────────────────────────────────────────────
CREATE TABLE invoices (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,                 -- Mandantenfilter — IMMER in WHERE
  nr           TEXT NOT NULL,
  customer     TEXT NOT NULL,
  service      TEXT NOT NULL,
  net          NUMERIC(12,2) NOT NULL CHECK (net >= 0),
  vat_rate     SMALLINT NOT NULL CHECK (vat_rate IN (0,7,19)),
  gross        NUMERIC(12,2) NOT NULL CHECK (gross >= 0),
  payment_days SMALLINT NOT NULL DEFAULT 14,
  date         DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date     DATE GENERATED ALWAYS AS (date + payment_days) STORED,
  status       TEXT NOT NULL DEFAULT 'open'
                 CHECK (status IN ('open','paid','overdue','cancelled')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX idx_invoices_tenant_nr ON invoices(tenant_id, nr);
CREATE INDEX idx_invoices_tenant_created ON invoices(tenant_id, created_at DESC);
CREATE INDEX idx_invoices_status ON invoices(tenant_id, status);

-- Lückenlose, race-freie Rechnungsnummern: ein Zähler pro Mandant, atomar hochgezählt.
CREATE TABLE invoice_counters (
  tenant_id   UUID PRIMARY KEY,
  last_number INTEGER NOT NULL DEFAULT 0
);

-- ── Belege (Ausgaben) ─────────────────────────────────────────────────────────
CREATE TABLE receipts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  vendor      TEXT NOT NULL,
  category    TEXT NOT NULL,
  amount      NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  vat_rate    SMALLINT NOT NULL CHECK (vat_rate IN (0,7,19)),
  net         NUMERIC(12,2) NOT NULL CHECK (net >= 0),
  date        DATE NOT NULL DEFAULT CURRENT_DATE,
  note        TEXT,
  file_path   TEXT,              -- gespeicherter Beleg-Scan (verschlüsselt)
  deleted_at  TIMESTAMPTZ,       -- GoBD: Belege werden storniert, nie physisch gelöscht
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_receipts_tenant_date ON receipts(tenant_id, date DESC, created_at DESC) WHERE deleted_at IS NULL;

-- ── Mitarbeiter ───────────────────────────────────────────────────────────────
CREATE TABLE employees (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  first_name    TEXT NOT NULL,
  last_name     TEXT NOT NULL,
  email         TEXT,
  position      TEXT,
  employment_type TEXT CHECK (employment_type IN ('fulltime', 'parttime', 'minijob')),
  salary_gross  NUMERIC(10,2) NOT NULL CHECK (salary_gross >= 0),
  tax_class     SMALLINT NOT NULL CHECK (tax_class BETWEEN 1 AND 6),
  start_date    DATE NOT NULL,
  iban          TEXT,  -- verschlüsselt gespeichert (AES-256-GCM)
  deleted_at    TIMESTAMPTZ,  -- Lohnunterlagen unterliegen Aufbewahrungsfristen
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_employees_name     ON employees(tenant_id, last_name, first_name) WHERE deleted_at IS NULL;

-- ── Lohnabrechnungen ─────────────────────────────────────────────────────────
CREATE TABLE payrolls (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  month       TEXT NOT NULL CHECK (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  gross_pay   NUMERIC(10,2) NOT NULL CHECK (gross_pay >= 0),
  net_pay     NUMERIC(10,2) NOT NULL CHECK (net_pay >= 0),
  taxes       NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (taxes >= 0),
  social_sec  NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (social_sec >= 0),
  note        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(employee_id, month)
);

CREATE INDEX idx_payrolls_tenant_employee ON payrolls(tenant_id, employee_id, month DESC);

-- ── Audit-Log (Änderungsprotokoll, nur anhängen) ──────────────────────────────
-- Die App-Rolle darf hier nur INSERT und SELECT — kein UPDATE, kein DELETE.
CREATE TABLE audit_log (
  id         BIGSERIAL PRIMARY KEY,
  tenant_id  UUID NOT NULL,
  user_id    UUID,
  action     TEXT NOT NULL,   -- 'create' | 'update' | 'cancel'
  entity     TEXT NOT NULL,   -- 'invoice' | 'receipt' | 'employee' | 'payroll'
  entity_id  UUID NOT NULL,
  ip         TEXT,
  changes    JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_tenant_created ON audit_log(tenant_id, created_at DESC);
CREATE INDEX idx_audit_entity         ON audit_log(tenant_id, entity, entity_id);

-- ── Security Log ─────────────────────────────────────────────────────────────
-- Audit-Trail für sicherheitsrelevante Ereignisse (Login, Sperrung, Zugriffsverstöße).
-- Niemals Passwörter, Hashes oder Stack-Traces speichern.
CREATE TABLE security_log (
  id         BIGSERIAL PRIMARY KEY,
  event_type TEXT NOT NULL,  -- 'login_ok' | 'login_fail' | 'account_locked' | 'tenant_violation'
  user_id    UUID REFERENCES users(id) ON DELETE SET NULL,
  tenant_id  UUID,
  ip         TEXT,
  details    JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_security_log_type    ON security_log(event_type, created_at DESC);
CREATE INDEX idx_security_log_user    ON security_log(user_id, created_at DESC);
CREATE INDEX idx_security_log_created ON security_log(created_at DESC);

-- ── Trigger: updated_at automatisch setzen ────────────────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$;

CREATE TRIGGER trg_users_updated      BEFORE UPDATE ON users     FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_invoices_updated   BEFORE UPDATE ON invoices  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_receipts_updated   BEFORE UPDATE ON receipts  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_employees_updated  BEFORE UPDATE ON employees FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ── Row Level Security (RLS) — Datenbank-Ebene ───────────────────────────────
-- Die API verbindet sich als Rolle bk_app (kein Owner, kein Superuser) und setzt pro
-- Transaktion app.current_tenant (siehe api/lib/tenantDb.js). FORCE sorgt dafür, dass
-- die Policies auch für den Tabellen-Owner gelten. Fehlt die Einstellung, sieht die
-- Session keine Zeilen.

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'bk_app') THEN
    CREATE ROLE bk_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
END $$;

ALTER TABLE invoices         ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE receipts         ENABLE ROW LEVEL SECURITY;
ALTER TABLE employees        ENABLE ROW LEVEL SECURITY;
ALTER TABLE payrolls         ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log        ENABLE ROW LEVEL SECURITY;

ALTER TABLE invoices         FORCE ROW LEVEL SECURITY;
ALTER TABLE invoice_counters FORCE ROW LEVEL SECURITY;
ALTER TABLE receipts         FORCE ROW LEVEL SECURITY;
ALTER TABLE employees        FORCE ROW LEVEL SECURITY;
ALTER TABLE payrolls         FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_log        FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON invoices
  USING      (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::UUID)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::UUID);

CREATE POLICY tenant_isolation ON invoice_counters
  USING      (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::UUID)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::UUID);

CREATE POLICY tenant_isolation ON receipts
  USING      (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::UUID)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::UUID);

CREATE POLICY tenant_isolation ON employees
  USING      (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::UUID)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::UUID);

CREATE POLICY tenant_isolation ON payrolls
  USING      (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::UUID)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::UUID);

CREATE POLICY tenant_isolation ON audit_log
  USING      (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::UUID)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::UUID);

-- ── Rechte der App-Rolle (Least Privilege) ────────────────────────────────────
-- Kein DELETE auf Rechnungen, Belege, Lohn und Audit: GoBD verlangt Unveränderbarkeit.
GRANT USAGE ON SCHEMA public TO bk_app;
GRANT SELECT, INSERT, UPDATE ON users, invoices, receipts, employees, payrolls, invoice_counters TO bk_app;
GRANT SELECT ON stb_assignments TO bk_app;
GRANT SELECT, INSERT ON audit_log TO bk_app;
GRANT INSERT ON security_log TO bk_app;
GRANT USAGE ON SEQUENCE audit_log_id_seq, security_log_id_seq TO bk_app;
