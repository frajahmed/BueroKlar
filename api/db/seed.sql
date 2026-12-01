-- Seed-Daten für Entwicklung und Tests
-- Diese Datei wird NUR beim ersten Start ausgeführt (docker-entrypoint-initdb.d/)

-- Demo-Nutzer: Passwort = "Demo1234" (bcrypt, 12 rounds)
-- In Production NIEMALS echte Passwörter im Seed speichern
INSERT INTO users (email, password_hash, name, role, tenant_id) VALUES
  ('demo@bueroklar.de',
   '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMUMD/m2lX5vT.aBq2Dj1G1Fmy',
   'Demo Inhaber',
   'inhaber',
   '00000000-0000-0000-0000-000000000001'
  )
ON CONFLICT (email) DO NOTHING;
