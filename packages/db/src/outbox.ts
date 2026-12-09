import type { PoolClient } from "pg";

export interface OutboxEventInput {
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  idempotencyKey: string;
  payload: Record<string, unknown>;
}

export async function enqueueOutboxEvent(
  tx: PoolClient,
  event: OutboxEventInput,
): Promise<string | null> {
  const inserted = await tx.query<{ id: string }>(
    `INSERT INTO outbox_events
      (event_type, aggregate_type, aggregate_id, idempotency_key, payload)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (idempotency_key) DO NOTHING
     RETURNING id`,
    [
      event.eventType,
      event.aggregateType,
      event.aggregateId,
      event.idempotencyKey,
      JSON.stringify(event.payload),
    ],
  );
  const eventId = inserted.rows[0]?.id;
  if (!eventId) return null;

  await tx.query(
    `INSERT INTO outbox_deliveries (event_id) VALUES ($1)`,
    [eventId],
  );
  return eventId;
}

export async function appendAuditEntry(
  tx: PoolClient,
  input: {
    actorUserId?: string;
    action: string;
    resourceType: string;
    resourceId?: string;
    reason?: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  await tx.query(
    `INSERT INTO audit_log
      (actor_user_id, action, resource_type, resource_id, reason, metadata)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      input.actorUserId ?? null,
      input.action,
      input.resourceType,
      input.resourceId ?? null,
      input.reason ?? null,
      JSON.stringify(input.metadata ?? {}),
    ],
  );
}
