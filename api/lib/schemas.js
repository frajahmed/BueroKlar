import { z } from 'zod';

// z.enum akzeptiert nur Strings — Zahlen müssen als Literal-Union geprüft werden.
export const vatRateSchema = z.union([z.literal(0), z.literal(7), z.literal(19)]);

export const uuidSchema = z.string().uuid();

export const paginationSchema = z.object({
  limit:  z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});
