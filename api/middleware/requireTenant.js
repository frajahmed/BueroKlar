import { db } from '../server.js';

/**
 * Tenant-Isolation-Middleware.
 *
 * Stellt sicher, dass jeder API-Zugriff auf Daten exklusiv auf den
 * eigenen Mandanten (tenantId aus dem JWT) beschränkt ist.
 *
 * Steuerberater-Sonderregel: Ein Steuerberater darf nur Daten von
 * Mandanten sehen, die ihm explizit zugewiesen wurden (Tabelle stb_assignments).
 * Er sieht NIEMALS alle Mandanten — nur seine zugewiesenen.
 *
 * req.tenantId   → eigene tenantId des eingeloggten Nutzers
 * req.allowedTenantIds → Set der Tenant-IDs auf die zugegriffen werden darf
 */
export async function requireTenant(req, res, next) {
  const { sub: userId, role, tenantId } = req.user;

  if (!tenantId) {
    return res.status(403).json({ error: 'Kein Mandant zugewiesen' });
  }

  req.tenantId = tenantId;

  if (role === 'stb') {
    // Steuerberater: nur explizit zugewiesene Mandanten
    const result = await db.query(
      'SELECT tenant_id FROM stb_assignments WHERE stb_user_id = $1',
      [userId],
    );
    req.allowedTenantIds = new Set(result.rows.map(r => r.tenant_id));

    if (req.allowedTenantIds.size === 0) {
      return res.status(403).json({ error: 'Keine Mandanten zugewiesen' });
    }
  } else {
    // Alle anderen Rollen sehen nur ihre eigene tenantId
    req.allowedTenantIds = new Set([tenantId]);
  }

  next();
}

/**
 * Hilfsfunktion für Route-Handler:
 * Prüft ob ein angeforderter Mandant erlaubt ist.
 *
 * Verwendung in einem Route-Handler:
 *   const tenantId = assertTenantAccess(req, res, requestedTenantId);
 *   if (!tenantId) return; // res.status(403) wurde bereits gesendet
 */
export function assertTenantAccess(req, res, requestedTenantId) {
  if (!req.allowedTenantIds.has(requestedTenantId)) {
    res.status(403).json({ error: 'Kein Zugriff auf diesen Mandanten' });
    return null;
  }
  return requestedTenantId;
}
