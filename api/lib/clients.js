import pg from 'pg';
import { createClient } from 'redis';
import { reportError } from './errors.js';

export const db = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: parseInt(process.env.DB_POOL_MAX || '20', 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 2_000,
  statement_timeout: 10_000,
});
db.on('error', err => reportError(err, { source: 'postgres-pool' }));

export const redis = createClient({ url: process.env.REDIS_URL });
redis.on('error', err => reportError(err, { source: 'redis' }));
await redis.connect();
