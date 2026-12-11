import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';

const ALGORITHM = 'HS256';
const ISSUER = 'bueroklar';
const AUDIENCE = 'bueroklar-api';

const secret = () => process.env.JWT_SECRET;

export function signAccessToken(user) {
  const claims = { sub: user.id, email: user.email, role: user.role, tenantId: user.tenant_id, typ: 'access' };
  return jwt.sign(claims, secret(), {
    algorithm: ALGORITHM, issuer: ISSUER, audience: AUDIENCE,
    expiresIn: process.env.JWT_EXPIRES_IN || '15m',
  });
}

export function signRefreshToken(user) {
  return jwt.sign({ sub: user.id, typ: 'refresh' }, secret(), {
    algorithm: ALGORITHM, issuer: ISSUER, audience: AUDIENCE,
    jwtid: randomUUID(), expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  });
}

function verify(token, expectedType) {
  const claims = jwt.verify(token, secret(), { algorithms: [ALGORITHM], issuer: ISSUER, audience: AUDIENCE });
  if (claims.typ !== expectedType) throw new jwt.JsonWebTokenError('falscher Token-Typ');
  return claims;
}

export const verifyAccessToken = token => verify(token, 'access');
export const verifyRefreshToken = token => verify(token, 'refresh');
