import { db } from '../lib/clients.js';
import { logSecurityEvent, extractIp } from './securityLog.js';

export async function requireTenant(req, res, next) {
  const { sub: userId, role, tenantId } = req.user;

  if (!tenantId) return res.status(403).json({ error: 'Kein Mandant zugewiesen' });

  req.tenantId = tenantId;

  if (role === 'stb') {
    // Steuerberater sehen nur explizit zugewiesene Mandanten, nie alle.
    const result = await db.query(
      'SELECT tenant_id FROM stb_assignments WHERE stb_user_id = $1',
      [userId],
    );
    req.allowedTenantIds = new Set(result.rows.map(r => r.tenant_id));
    if (req.allowedTenantIds.size === 0) {
      return res.status(403).json({ error: 'Keine Mandanten zugewiesen' });
    }
  } else {
    req.allowedTenantIds = new Set([tenantId]);
  }

  next();
}

export function assertTenantAccess(req, res, requestedTenantId) {
  if (!req.allowedTenantIds.has(requestedTenantId)) {
    logSecurityEvent('tenant_violation', {
      userId: req.user.sub,
      tenantId: req.user.tenantId,
      ip: extractIp(req),
      reason: `requested tenant ${requestedTenantId}`,
    });
    res.status(403).json({ error: 'Kein Zugriff auf diesen Mandanten' });
    return null;
  }
  return requestedTenantId;
}
