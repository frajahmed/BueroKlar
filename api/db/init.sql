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

CREATE INDEX idx_invoices_tenant ON invoices(tenant_id);
CREATE INDEX idx_invoices_status ON invoices(tenant_id, status);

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
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_receipts_tenant ON receipts(tenant_id);

-- ── Mitarbeiter ───────────────────────────────────────────────────────────────
CREATE TABLE employees (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  first_name    TEXT NOT NULL,
  last_name     TEXT NOT NULL,
  email         TEXT,
  position      TEXT,
  salary_gross  NUMERIC(10,2) NOT NULL CHECK (salary_gross >= 0),
  tax_class     SMALLINT NOT NULL CHECK (tax_class BETWEEN 1 AND 6),
  start_date    DATE NOT NULL,
  iban          TEXT,  -- verschlüsselt gespeichert (AES-256-GCM)
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_employees_tenant   ON employees(tenant_id);
CREATE INDEX idx_employees_name     ON employees(tenant_id, last_name, first_name);

-- ── Lohnabrechnungen ─────────────────────────────────────────────────────────
CREATE TABLE payrolls (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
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
-- RLS stellt sicher, dass selbst bei einem SQL-Fehler im API-Code
-- ein Mandant niemals Daten eines anderen Mandanten sieht.

ALTER TABLE invoices  ENABLE ROW LEVEL SECURITY;
ALTER TABLE receipts  ENABLE ROW LEVEL SECURITY;
ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
-- payrolls hat keine direkte tenant_id — Zugriff wird über employees (tenant_id) gesichert

-- Policy: Jede Session kann nur Zeilen mit ihrer eigenen tenant_id lesen/schreiben.
-- Die API setzt SET LOCAL app.current_tenant = '<tenantId>' vor jedem Query.

CREATE POLICY tenant_isolation ON invoices
  USING (tenant_id = current_setting('app.current_tenant')::UUID);

CREATE POLICY tenant_isolation ON receipts
  USING (tenant_id = current_setting('app.current_tenant')::UUID);

CREATE POLICY tenant_isolation ON employees
  USING (tenant_id = current_setting('app.current_tenant')::UUID);

-- payrolls: Zugriff über employees-JOIN in der API gesichert (kein direkter tenant_id-Filter möglich)
