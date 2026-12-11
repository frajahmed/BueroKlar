export function recordAudit(client, req, action, entity, entityId, changes = {}) {
  return client.query(
    `INSERT INTO audit_log (tenant_id, user_id, action, entity, entity_id, ip, changes)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [req.tenantId, req.user.sub, action, entity, entityId, req.ip, JSON.stringify(changes)],
  );
}
