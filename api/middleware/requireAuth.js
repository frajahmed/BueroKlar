import { verifyAccessToken } from '../lib/tokens.js';

export function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Nicht authentifiziert' });
  }

  try {
    req.user = verifyAccessToken(header.slice(7));
    next();
  } catch (err) {
    const message = err.name === 'TokenExpiredError'
      ? 'Sitzung abgelaufen — bitte neu einloggen'
      : 'Ungültiger Token';
    res.status(401).json({ error: message });
  }
}
