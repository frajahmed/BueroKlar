import { db } from '../lib/clients.js';

// Sicherheitsereignisse strukturiert loggen — für Audit-Trail und Anomalie-Erkennung.
// Stack-Traces und interne Details niemals in security_log speichern.
export async function logSecurityEvent(type, details = {}) {
  try {
    await db.query(
      `INSERT INTO security_log (event_type, user_id, tenant_id, ip, details)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        type,
        details.userId || null,
        details.tenantId || null,
        details.ip || null,
        JSON.stringify({
          email: details.email || undefined,
          reason: details.reason || undefined,
          attemptCount: details.attemptCount || undefined,
        }),
      ],
    );
  } catch {
    // Log-Fehler dürfen den normalen Request-Flow nicht unterbrechen
    console.error('[security-log] DB write failed for event:', type);
  }
}

export function extractIp(req) {
  return req.headers['x-real-ip'] || req.ip || 'unknown';
}
