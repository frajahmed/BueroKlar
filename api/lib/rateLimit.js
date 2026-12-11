import { rateLimit } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { redis } from './clients.js';

// Zähler liegen in Redis, damit das Limit auch mit mehreren API-Instanzen gilt.
export function limiter({ name, windowMs, limit, ...options }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: new RedisStore({
      sendCommand: (...args) => redis.sendCommand(args),
      prefix: `rl:${name}:`,
    }),
    ...options,
  });
}
