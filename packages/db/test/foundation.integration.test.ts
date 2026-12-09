import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { enqueueOutboxEvent } from "../src/outbox";
import { processOutbox } from "../src/outbox-delivery";

let pool: Pool;

vi.mock("../src/client", () => ({
  getPoolClient: () => pool.connect(),
}));

import { executeIdempotent, IdempotencyConflictError } from "../src/idempotency";

const databaseUrl = process.env.KNABJAM_TEST_DATABASE_URL;
const principalId = `phase0-integration-${randomUUID()}`;

describe.skipIf(!databaseUrl)("Postgres foundations", () => {
  beforeAll(async () => {
    if (!databaseUrl) throw new Error("KNABJAM_TEST_DATABASE_URL is required.");
    const url = new URL(databaseUrl);
    if (
      url.pathname !== "/knabjam_phase0_test" ||
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    ) {
      throw new Error("Integration tests require a local knabjam_phase0_test database.");
    }
    pool = new Pool({ connectionString: databaseUrl, max: 8 });
    await pool.query("SELECT 1");
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await pool.query("DELETE FROM idempotency_records WHERE principal_id = $1", [principalId]);
    } finally {
      await pool.end();
    }
  });

  it("serializes concurrent replays and rejects a different request", async () => {
    const input = {
      principalId,
      key: "concurrent",
      requestHash: "request-a",
      method: "POST",
      path: "/api/v1/test",
    };
    const schema = z.object({ result: z.string() });
    let operations = 0;
    const operation = async () => {
      operations += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return { status: 201, body: { result: "created" } };
    };

    const results = await Promise.all(
      Array.from({ length: 6 }, () => executeIdempotent(input, schema, operation)),
    );
    expect(operations).toBe(1);
    expect(results).toHaveLength(6);
    expect(results.every((result) => result.status === 201 && result.body.result === "created")).toBe(true);
    await expect(
      executeIdempotent({ ...input, requestHash: "request-b" }, schema, operation),
    ).rejects.toBeInstanceOf(IdempotencyConflictError);
  });

  it("allows retry after an operation rolls back", async () => {
    const input = {
      principalId,
      key: "rollback",
      requestHash: "request-a",
      method: "POST",
      path: "/api/v1/test",
    };
    const schema = z.object({ result: z.string() });
    await expect(
      executeIdempotent(input, schema, async () => {
        throw new Error("operation failed");
      }),
    ).rejects.toThrow("operation failed");
    const result = await executeIdempotent(input, schema, async () => ({
      status: 200,
      body: { result: "retried" },
    }));
    expect(result.body.result).toBe("retried");
  });

  it("rolls back outbox events with their transaction and deduplicates them", async () => {
    const client = await pool.connect();
    const eventKey = `phase0-integration-${randomUUID()}`;
    try {
      await client.query("BEGIN");
      const event = {
        eventType: "test.event",
        aggregateType: "test",
        aggregateId: "test",
        idempotencyKey: eventKey,
        payload: { test: true },
      };
      const eventId = await enqueueOutboxEvent(client, event);
      expect(eventId).toBeTruthy();
      expect(await enqueueOutboxEvent(client, event)).toBeNull();
      const deliveries = await client.query(
        "SELECT status FROM outbox_deliveries WHERE event_id = $1",
        [eventId],
      );
      expect(deliveries.rows).toEqual([{ status: "pending" }]);
      await client.query("ROLLBACK");
      const persisted = await pool.query(
        "SELECT id FROM outbox_events WHERE idempotency_key = $1",
        [eventKey],
      );
      expect(persisted.rowCount).toBe(0);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });

  it("rejects mutations to append-only event records", async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const eventId = await enqueueOutboxEvent(client, {
        eventType: "test.event",
        aggregateType: "test",
        aggregateId: "test",
        idempotencyKey: `phase0-integration-${randomUUID()}`,
        payload: {},
      });
      await expect(
        client.query("UPDATE outbox_events SET event_type = $1 WHERE id = $2", [
          "changed",
          eventId,
        ]),
      ).rejects.toMatchObject({ code: "55000" });
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });

  it("enforces default-deny row security on application tables", async () => {
    const tables = [
      "account", "audit_log", "config_versions", "feature_flags",
      "idempotency_records", "outbox_deliveries", "outbox_events", "profiles",
      "rateLimit", "role_assignments", "session", "user", "verification",
    ];
    const result = await pool.query<{
      name: string;
      enabled: boolean;
      forced: boolean;
      policies: string;
    }>(
      `SELECT c.relname AS name, c.relrowsecurity AS enabled,
              c.relforcerowsecurity AS forced,
              (SELECT count(*) FROM pg_policies p
               WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS policies
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relname = ANY($1::text[])`,
      [tables],
    );
    expect(result.rows).toHaveLength(tables.length);
    for (const table of result.rows) {
      expect(table).toMatchObject({ enabled: true, forced: true, policies: "0" });
    }
  });

  it("assigns distinct Realtime UUIDs without replacing account IDs", async () => {
    const client = await pool.connect();
    const firstId = `phase0-user-${randomUUID()}`;
    const secondId = `phase0-user-${randomUUID()}`;
    try {
      await client.query("BEGIN");
      const result = await client.query<{ id: string; realtime_subject: string }>(
        `INSERT INTO "user" (id, name, email)
         VALUES ($1, 'Test', $2), ($3, 'Test', $4)
         RETURNING id, realtime_subject`,
        [firstId, `${firstId}@example.test`, secondId, `${secondId}@example.test`],
      );
      expect(result.rows.map((row) => row.id)).toEqual([firstId, secondId]);
      expect(result.rows[0]?.realtime_subject).toMatch(/^[0-9a-f-]{36}$/);
      expect(result.rows[0]?.realtime_subject).not.toBe(result.rows[1]?.realtime_subject);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });

  it("delivers a registered event once under concurrent workers", async () => {
    const client = await pool.connect();
    const eventType = `test.${randomUUID()}`;
    let eventId: string | null;
    try {
      await client.query("BEGIN");
      eventId = await enqueueOutboxEvent(client, {
        eventType,
        aggregateType: "test",
        aggregateId: "test",
        idempotencyKey: `phase0-integration-${randomUUID()}`,
        payload: {},
      });
      await client.query("COMMIT");
    } finally {
      client.release();
    }

    const outcomes = await Promise.all(
      Array.from({ length: 4 }, () =>
        processOutbox({
          [eventType]: async (tx) => {
            await tx.query(
              `INSERT INTO idempotency_records
               (principal_id, key, request_hash, method, path, expires_at)
               VALUES ($1, $2, 'test', 'POST', '/test', now() + interval '1 day')`,
              [principalId, eventType],
            );
          },
        }),
      ),
    );
    expect(outcomes.reduce((total, outcome) => total + outcome.delivered, 0)).toBe(1);
    const effect = await pool.query(
      "SELECT id FROM idempotency_records WHERE principal_id = $1 AND key = $2",
      [principalId, eventType],
    );
    expect(effect.rowCount).toBe(1);
    const delivery = await pool.query(
      "SELECT status, attempts FROM outbox_deliveries WHERE event_id = $1",
      [eventId],
    );
    expect(delivery.rows).toEqual([{ status: "delivered", attempts: 1 }]);
  });

  it("rolls back a failed handler and leaves the event pending for retry", async () => {
    const client = await pool.connect();
    const eventType = `test.${randomUUID()}`;
    let eventId: string | null;
    try {
      await client.query("BEGIN");
      eventId = await enqueueOutboxEvent(client, {
        eventType,
        aggregateType: "test",
        aggregateId: "test",
        idempotencyKey: `phase0-integration-${randomUUID()}`,
        payload: {},
      });
      await client.query("COMMIT");
    } finally {
      client.release();
    }

    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const outcome = await processOutbox({
        [eventType]: async (tx) => {
          await tx.query(
            `INSERT INTO idempotency_records
             (principal_id, key, request_hash, method, path, expires_at)
             VALUES ($1, $2, 'test', 'POST', '/test', now() + interval '1 day')`,
            [principalId, eventType],
          );
          throw new Error("test handler failed");
        },
      });
      expect(outcome.failed).toBe(1);
      const effect = await pool.query(
        "SELECT id FROM idempotency_records WHERE principal_id = $1 AND key = $2",
        [principalId, eventType],
      );
      expect(effect.rowCount).toBe(0);
      const delivery = await pool.query(
        `SELECT status, attempts, next_attempt_at > now() AS delayed
         FROM outbox_deliveries WHERE event_id = $1`,
        [eventId],
      );
      expect(delivery.rows).toEqual([{ status: "pending", attempts: 1, delayed: true }]);
      await pool.query(
        "UPDATE outbox_deliveries SET next_attempt_at = now() WHERE event_id = $1",
        [eventId],
      );
      const retry = await processOutbox({
        [eventType]: async (tx) => {
          await tx.query(
            `INSERT INTO idempotency_records
             (principal_id, key, request_hash, method, path, expires_at)
             VALUES ($1, $2, 'test', 'POST', '/test', now() + interval '1 day')`,
            [principalId, eventType],
          );
        },
      });
      expect(retry.delivered).toBe(1);
      const retriedDelivery = await pool.query(
        "SELECT status, attempts FROM outbox_deliveries WHERE event_id = $1",
        [eventId],
      );
      expect(retriedDelivery.rows).toEqual([{ status: "delivered", attempts: 2 }]);
    } finally {
      log.mockRestore();
    }
  });

  it("does not acknowledge unregistered event types", async () => {
    const client = await pool.connect();
    let eventId: string | null;
    try {
      await client.query("BEGIN");
      eventId = await enqueueOutboxEvent(client, {
        eventType: `test.${randomUUID()}`,
        aggregateType: "test",
        aggregateId: "test",
        idempotencyKey: `phase0-integration-${randomUUID()}`,
        payload: {},
      });
      await client.query("COMMIT");
    } finally {
      client.release();
    }
    expect((await processOutbox({})).unhandled).toBe(true);
    const delivery = await pool.query(
      "SELECT status, attempts FROM outbox_deliveries WHERE event_id = $1",
      [eventId],
    );
    expect(delivery.rows).toEqual([{ status: "pending", attempts: 0 }]);
  });
});
