import { uuidSchema } from '../lib/schemas.js';

export function uuidParam(req, res, next, value) {
  if (!uuidSchema.safeParse(value).success) {
    return res.status(400).json({ error: 'Ungültige ID' });
  }
  next();
}

export function parsePagination(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: 'Ungültige Seitenangabe' });
    req.page = parsed.data;
    next();
  };
}
