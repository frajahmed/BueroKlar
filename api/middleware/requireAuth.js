import jwt from 'jsonwebtoken';

/**
 * JWT-Middleware — prüft den Authorization-Header.
 * Erwartet: "Authorization: Bearer <accessToken>"
 *
 * Bei Erfolg: req.user = { sub, email, role, tenantId }
 * Bei Fehler: 401 Unauthorized
 */
export function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Nicht authentifiziert' });
  }

  const token = header.slice(7);
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch (err) {
    const message = err.name === 'TokenExpiredError'
      ? 'Sitzung abgelaufen — bitte neu einloggen'
      : 'Ungültiger Token';
    res.status(401).json({ error: message });
  }
}
