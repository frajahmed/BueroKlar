import { redis } from '../lib/clients.js';
import { createIdempotency } from '../lib/idempotency.js';

export const idempotency = createIdempotency(() => redis);
