const cookieName = '__Secure-bk_refresh';
const cookieOptions = { httpOnly: true, secure: true, sameSite: 'strict', path: '/api/auth' };

export function browserSession(req, res, next) {
  res.set('Cache-Control', 'no-store');
  req.browserSession = req.get('X-Bueroklar-Client') === 'browser';
  const origin = req.get('Origin');
  if (req.browserSession && (!origin || origin !== process.env.CORS_ORIGIN)) {
    return res.status(403).json({ requestId: req.id });
  }
  next();
}

export function readRefreshCookie(req) {
  const cookies = req.get('Cookie')?.split(';') ?? [];
  const cookie = cookies.map(value => value.trim()).find(value => value.startsWith(`${cookieName}=`));
  return cookie?.slice(cookieName.length + 1);
}

export function sendSession(req, res, user, { accessToken, refreshToken }) {
  if (req.browserSession) {
    res.cookie(cookieName, refreshToken, cookieOptions);
    return res.json({ user, accessToken });
  }
  return res.json({ user, accessToken, refreshToken });
}

export function clearRefreshCookie(res) {
  res.clearCookie(cookieName, cookieOptions);
}
