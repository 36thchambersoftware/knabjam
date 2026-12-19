import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { appendAuditEntry, enqueueOutboxEvent } from "../src/outbox";
import { processOutbox } from "../src/outbox-delivery";
import { publishFeatureFlag } from "../src/feature-flags";

let pool: Pool;
let rolePool: Pool | undefined;
let workerRole: "knabjam_runtime" | "knabjam_app" | null = null;

vi.mock("../src/client", () => ({
  getPoolClient: async () => {
    const client = await (workerRole ? rolePool! : pool).connect();
    try {
      if (workerRole) await client.query(`SET ROLE ${workerRole}`);
      return client;
    } catch (error) {
      client.release();
      throw error;
    }
  },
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
      await rolePool?.end();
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
      clientPolicies: string;
    }>(
      `SELECT c.relname AS name, c.relrowsecurity AS enabled,
              c.relforcerowsecurity AS forced,
              (SELECT count(*) FROM pg_policies p
               WHERE p.schemaname = 'public' AND p.tablename = c.relname
                 AND p.roles @> ARRAY['knabjam_runtime']::name[]) AS policies,
              (SELECT count(*) FROM pg_policies p
               WHERE p.schemaname = 'public' AND p.tablename = c.relname
                 AND p.roles && ARRAY['anon', 'authenticated']::name[]) AS "clientPolicies"
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relname = ANY($1::text[])`,
      [tables],
    );
    expect(result.rows).toHaveLength(tables.length);
    for (const table of result.rows) {
      expect(table).toMatchObject({ enabled: true, forced: true, clientPolicies: "0" });
      expect(Number(table.policies)).toBe(tables.includes(table.name) &&
        !["profiles", "role_assignments"].includes(table.name) ? 1 : 0);
    }
    const unsafeMemberships = await pool.query<{ count: string }>(
      `SELECT count(*) AS count
       FROM pg_auth_members m
       JOIN pg_roles granted ON granted.oid = m.roleid
       JOIN pg_roles member ON member.oid = m.member
       WHERE granted.rolname = 'knabjam_runtime'
         AND member.rolname IN ('anon', 'authenticated', 'authenticator', 'service_role')`,
    );
    expect(unsafeMemberships.rows[0]?.count).toBe("0");
  });

  it("revokes public API table and column grants without changing runtime access", async () => {
    const client = await pool.connect();
    const migration = await readFile(
      new URL("../../../supabase/migrations/20261219100000_revoke_public_api_table_grants.sql", import.meta.url),
      "utf8",
    );
    try {
      await client.query("BEGIN");
      for (const role of ["anon", "authenticated", "service_role"]) {
        await client.query(`DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${role}') THEN
            CREATE ROLE ${role} NOLOGIN;
          END IF;
        END $$`);
        await client.query(`GRANT ALL ON ALL TABLES IN SCHEMA public TO ${role}`);
        if (role !== "service_role") {
          await client.query(`GRANT SELECT (id), UPDATE (name) ON public."user" TO ${role}`);
          await client.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO ${role}`);
        }
      }
      await client.query('GRANT SELECT (id) ON public."user" TO PUBLIC');
      await client.query(migration);
      const permissions = await client.query<{
        count: string;
        runtimeSelect: boolean;
        serviceSelect: boolean;
      }>(
        `SELECT count(*) FILTER (WHERE
            has_any_column_privilege(r.oid, c.oid, 'SELECT') OR
            has_any_column_privilege(r.oid, c.oid, 'INSERT') OR
            has_any_column_privilege(r.oid, c.oid, 'UPDATE') OR
            has_any_column_privilege(r.oid, c.oid, 'REFERENCES') OR
            has_table_privilege(r.oid, c.oid, 'DELETE') OR
            has_table_privilege(r.oid, c.oid, 'TRUNCATE') OR
            has_table_privilege(r.oid, c.oid, 'TRIGGER')) AS count,
          has_table_privilege('knabjam_runtime', 'public."user"', 'SELECT') AS "runtimeSelect",
          has_table_privilege('service_role', 'public."user"', 'SELECT') AS "serviceSelect"
        FROM pg_roles r CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE r.rolname IN ('anon', 'authenticated') AND n.nspname = 'public'
          AND c.relname = ANY($1::text[])`,
        [[
          "account", "audit_log", "config_versions", "feature_flags", "idempotency_records",
          "outbox_deliveries", "outbox_events", "profiles", "rateLimit", "role_assignments",
          "session", "user", "verification",
        ]],
      );
      expect(permissions.rows).toEqual([{ count: "0", runtimeSelect: true, serviceSelect: true }]);

      await client.query("CREATE TABLE public.knabjam_test_default_grants (id integer)");
      const defaults = await client.query<{ role: string; select: boolean; truncate: boolean }>(
        `SELECT r.rolname AS role,
          has_table_privilege(r.oid, 'public.knabjam_test_default_grants', 'SELECT') AS "select",
          has_table_privilege(r.oid, 'public.knabjam_test_default_grants', 'TRUNCATE') AS truncate
        FROM pg_roles r WHERE r.rolname IN ('anon', 'authenticated') ORDER BY r.rolname`,
      );
      expect(defaults.rows).toEqual(["anon", "authenticated"].map((role) => ({
        role, select: false, truncate: false,
      })));
    } finally {
      await client.query("ROLLBACK");
      client.release();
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

  it("supports foundation operations with a non-bypass runtime role and narrowly scoped grants", async () => {
    const client = await pool.connect();
    const identity = `phase0-role-${randomUUID()}`;
    const eventType = `test.${randomUUID()}`;
    const flag = `test.${randomUUID()}`;
    try {
      await client.query("BEGIN");
      const role = await client.query<{
        rolcanlogin: boolean;
        rolsuper: boolean;
        rolcreatedb: boolean;
        rolcreaterole: boolean;
        rolreplication: boolean;
        rolbypassrls: boolean;
        rolinherit: boolean;
      }>(
        `SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole,
                rolreplication, rolbypassrls, rolinherit
         FROM pg_roles WHERE rolname = 'knabjam_runtime'`,
      );
      expect(role.rows[0]).toEqual({
        rolcanlogin: false,
        rolsuper: false,
        rolcreatedb: false,
        rolcreaterole: false,
        rolreplication: false,
        rolbypassrls: false,
        rolinherit: false,
      });
      const denied = await client.query<{ profile: boolean; auditDelete: boolean; eventUpdate: boolean }>(
        `SELECT has_table_privilege('knabjam_runtime', 'public.profiles', 'SELECT') AS profile,
                has_table_privilege('knabjam_runtime', 'public.audit_log', 'DELETE') AS "auditDelete",
                has_table_privilege('knabjam_runtime', 'public.outbox_events', 'UPDATE') AS "eventUpdate"`,
      );
      expect(denied.rows[0]).toEqual({ profile: false, auditDelete: false, eventUpdate: false });
      await client.query("GRANT knabjam_runtime TO CURRENT_USER WITH SET TRUE");
      await client.query("SET LOCAL ROLE knabjam_runtime");

      const user = await client.query<{ realtime_subject: string }>(
        `INSERT INTO "user" (id, name, email) VALUES ($1, 'Test', $2)
         RETURNING realtime_subject`,
        [identity, `${identity}@example.test`],
      );
      expect(user.rows[0]?.realtime_subject).toMatch(/^[0-9a-f-]{36}$/);
      await client.query(
        `INSERT INTO session (id, token, user_id, expires_at)
         VALUES ($1, $2, $3, now() + interval '1 hour')`,
        [identity, identity, identity],
      );
      await client.query(
        `INSERT INTO "rateLimit" (id, key, count, "lastRequest") VALUES ($1, $1, 1, 0)`,
        [identity],
      );
      await client.query(
        `INSERT INTO idempotency_records
         (principal_id, key, request_hash, method, path, expires_at)
         VALUES ($1, $1, 'hash', 'POST', '/test', now() + interval '1 hour')`,
        [identity],
      );
      const eventId = await enqueueOutboxEvent(client, {
        eventType,
        aggregateType: "test",
        aggregateId: identity,
        idempotencyKey: identity,
        payload: {},
      });
      expect(eventId).toBeTruthy();
      await client.query(
        "UPDATE outbox_deliveries SET attempts = attempts + 1 WHERE event_id = $1",
        [eventId],
      );
      await appendAuditEntry(client, {
        actorUserId: identity,
        action: "test",
        resourceType: "test",
      });
      expect(await publishFeatureFlag(client, {
        key: flag,
        enabled: false,
        actorUserId: identity,
        reason: "test",
      })).toMatchObject({ version: 1 });

      await client.query("SAVEPOINT restricted_operation");
      await expect(client.query("SELECT * FROM profiles")).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT restricted_operation");
      await expect(client.query("DELETE FROM audit_log")).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT restricted_operation");
      await expect(client.query("UPDATE outbox_events SET event_type = 'changed'")).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT restricted_operation");
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });

  it("honors inherited runtime grants without granting RLS bypass", async () => {
    const client = await pool.connect();
    const memberRole = `knabjam_member_test_${randomUUID().replaceAll("-", "")}`;
    const identity = `phase0-login-${randomUUID()}`;
    try {
      await client.query("BEGIN");
      await client.query(
        `CREATE ROLE "${memberRole}"
         NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT`,
      );
      await client.query(
        `GRANT knabjam_runtime TO "${memberRole}" WITH INHERIT TRUE, SET FALSE`,
      );
      await client.query(`GRANT "${memberRole}" TO CURRENT_USER WITH SET TRUE`);
      await client.query(`SET LOCAL ROLE "${memberRole}"`);

      const currentRole = await client.query<{ current_user: string }>(
        "SELECT current_user",
      );
      expect(currentRole.rows[0]?.current_user).toBe(memberRole);
      const user = await client.query(
        `INSERT INTO "user" (id, name, email) VALUES ($1, 'Test', $2)
         RETURNING realtime_subject`,
        [identity, `${identity}@example.test`],
      );
      expect(user.rowCount).toBe(1);
      await expect(client.query("SELECT * FROM profiles")).rejects.toMatchObject({
        code: "42501",
      });
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });

  it("provisions a login that inherits only the restricted runtime role", async () => {
    const result = await pool.query<{
      canLogin: boolean;
      superuser: boolean;
      canCreateDb: boolean;
      canCreateRole: boolean;
      replication: boolean;
      bypassRls: boolean;
      inherit: boolean;
      membershipInherit: boolean;
      membershipSet: boolean;
      membershipAdmin: boolean;
      userInsert: boolean;
      profileSelect: boolean;
    }>(
      `SELECT app.rolcanlogin AS "canLogin", app.rolsuper AS "superuser",
              app.rolcreatedb AS "canCreateDb", app.rolcreaterole AS "canCreateRole",
              app.rolreplication AS replication, app.rolbypassrls AS "bypassRls",
              app.rolinherit AS inherit, membership.inherit_option AS "membershipInherit",
              membership.set_option AS "membershipSet", membership.admin_option AS "membershipAdmin",
              has_table_privilege(app.oid, 'public.user', 'INSERT') AS "userInsert",
              has_table_privilege(app.oid, 'public.profiles', 'SELECT') AS "profileSelect"
       FROM pg_roles app
       JOIN pg_auth_members membership ON membership.member = app.oid
       JOIN pg_roles runtime ON runtime.oid = membership.roleid
       WHERE app.rolname = 'knabjam_app' AND runtime.rolname = 'knabjam_runtime'`,
    );
    expect(result.rows).toEqual([{
      canLogin: true,
      superuser: false,
      canCreateDb: false,
      canCreateRole: false,
      replication: false,
      bypassRls: false,
      inherit: true,
      membershipInherit: true,
      membershipSet: false,
      membershipAdmin: false,
      userInsert: true,
      profileSelect: false,
    }]);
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

  it("runs the outbox worker using the migration-created restricted role", async () => {
    const eventType = `test.${randomUUID()}`;
    const client = await pool.connect();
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
    expect(eventId).toBeTruthy();

    await pool.query("GRANT knabjam_app TO CURRENT_USER WITH INHERIT TRUE, SET TRUE");
    try {
      rolePool = new Pool({
        connectionString: databaseUrl,
        max: 2,
      });
      const roleClient = await rolePool.connect();
      try {
        await roleClient.query("SET ROLE knabjam_app");
        expect((await roleClient.query("SELECT current_user")).rows[0]?.current_user)
          .toBe("knabjam_app");
      } finally {
        roleClient.release();
      }

      workerRole = "knabjam_app";
      const outcome = await processOutbox({
        [eventType]: async (tx) => {
          await tx.query(
            `INSERT INTO idempotency_records
             (principal_id, key, request_hash, method, path, expires_at)
             VALUES ($1, $2, 'test', 'POST', '/test', now() + interval '1 day')`,
            [principalId, eventType],
          );
        },
      });
      expect(outcome).toMatchObject({ delivered: 1, failed: 0 });
    } finally {
      workerRole = null;
      await rolePool?.end();
      rolePool = undefined;
      await pool.query("REVOKE knabjam_app FROM CURRENT_USER");
    }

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
