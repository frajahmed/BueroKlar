import { logSecurityEvent, extractIp } from './securityLog.js';

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (allowedRoles.includes(req.user.role)) return next();

    logSecurityEvent('role_violation', {
      userId: req.user.sub,
      tenantId: req.user.tenantId,
      ip: extractIp(req),
      reason: `${req.method} ${req.baseUrl} als ${req.user.role}`,
    });
    res.status(403).json({ error: 'Keine Berechtigung' });
  };
}
