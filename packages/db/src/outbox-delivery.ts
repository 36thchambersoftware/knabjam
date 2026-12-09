import type { PoolClient } from "pg";
import { getPoolClient } from "./client";

export interface OutboxEvent {
  id: string;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  idempotencyKey: string;
  payload: unknown;
}

export type OutboxHandler = (tx: PoolClient, event: OutboxEvent) => Promise<void>;
export type OutboxHandlers = Record<string, OutboxHandler>;

export async function processOutbox(
  handlers: OutboxHandlers,
  limit = 10,
): Promise<{ delivered: number; failed: number; unhandled: boolean }> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new Error("Outbox batch size must be an integer between 1 and 100.");
  }

  const eventTypes = Object.keys(handlers);
  let delivered = 0;
  let failed = 0;

  for (let index = 0; index < limit && eventTypes.length > 0; index += 1) {
    const client = await getPoolClient();
    try {
      await client.query("BEGIN");
      const selected = await client.query<OutboxEvent>(
        `SELECT e.id, e.event_type AS "eventType",
                e.aggregate_type AS "aggregateType", e.aggregate_id AS "aggregateId",
                e.idempotency_key AS "idempotencyKey", e.payload
         FROM outbox_deliveries d
         JOIN outbox_events e ON e.id = d.event_id
         WHERE d.status = 'pending' AND d.next_attempt_at <= now()
           AND e.event_type = ANY($1::text[])
         ORDER BY d.next_attempt_at, e.id
         FOR UPDATE OF d SKIP LOCKED
         LIMIT 1`,
        [eventTypes],
      );
      const event = selected.rows[0];
      if (!event) {
        await client.query("COMMIT");
        break;
      }

      const handler = handlers[event.eventType];
      if (!handler) throw new Error("Outbox handler registration changed during processing.");
      await client.query("SAVEPOINT outbox_handler");
      try {
        await handler(client, event);
      } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT outbox_handler");
        await client.query(
          `UPDATE outbox_deliveries
           SET attempts = attempts + 1,
               next_attempt_at = now() + make_interval(secs => LEAST(3600, 30 * power(2, LEAST(attempts, 7)))::integer),
               last_error = 'handler_failed', updated_at = now()
           WHERE event_id = $1`,
          [event.id],
        );
        await client.query("COMMIT");
        console.error("Outbox handler failed", {
          eventType: event.eventType,
          errorName: error instanceof Error ? error.name : "UnknownError",
        });
        failed += 1;
        continue;
      }

      await client.query(
        `UPDATE outbox_deliveries
         SET status = 'delivered', attempts = attempts + 1,
             delivered_at = now(), last_error = NULL, updated_at = now()
         WHERE event_id = $1`,
        [event.id],
      );
      await client.query("COMMIT");
      delivered += 1;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  const client = await getPoolClient();
  try {
    const unhandled = await client.query<{ found: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM outbox_deliveries d
         JOIN outbox_events e ON e.id = d.event_id
         WHERE d.status = 'pending' AND NOT (e.event_type = ANY($1::text[]))
       ) AS found`,
      [eventTypes],
    );
    return { delivered, failed, unhandled: unhandled.rows[0]?.found === true };
  } finally {
    client.release();
  }
}
