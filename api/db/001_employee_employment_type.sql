ALTER TABLE employees ADD COLUMN IF NOT EXISTS employment_type TEXT
  CHECK (employment_type IN ('fulltime', 'parttime', 'minijob'));
