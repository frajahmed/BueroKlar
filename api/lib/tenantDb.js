import { db } from './clients.js';

// Setzt die Mandanten-ID pro Transaktion, damit die RLS-Policies der Datenbank greifen.
export async function withTenant(tenantId, work) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_tenant', $1, true)", [tenantId]);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
