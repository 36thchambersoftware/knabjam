import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import type { ZodType } from "zod";
import { getPoolClient } from "./client";

export interface MutationResult<T> {
  status: number;
  body: T;
  headers?: Record<string, string>;
}

export class IdempotencyConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IdempotencyConflictError";
  }
}

export function hashRequest(method: string, path: string, body: string): string {
  return createHash("sha256")
    .update(`${method.toUpperCase()}\n${path}\n${body}`)
    .digest("hex");
}

export async function executeIdempotent<T>(
  input: {
    principalId: string;
    key: string;
    requestHash: string;
    method: string;
    path: string;
  },
  responseSchema: ZodType<T>,
  operation: (tx: PoolClient) => Promise<MutationResult<T>>,
): Promise<MutationResult<T>> {
  if (!/^[\x21-\x7e]{1,200}$/.test(input.key)) {
    throw new IdempotencyConflictError(
      "Idempotency-Key must contain 1 to 200 visible ASCII characters.",
    );
  }

  const client = await getPoolClient();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO idempotency_records
        (principal_id, key, request_hash, method, path, expires_at)
       VALUES ($1, $2, $3, $4, $5, now() + interval '24 hours')
       ON CONFLICT (principal_id, key) DO NOTHING`,
      [
        input.principalId,
        input.key,
        input.requestHash,
        input.method.toUpperCase(),
        input.path,
      ],
    );

    const record = await client.query<{
      request_hash: string;
      method: string;
      path: string;
      response_status: number | null;
      response_body: unknown;
      response_headers: Record<string, string> | null;
      expired: boolean;
    }>(
      `SELECT request_hash, method, path, response_status, response_body,
              response_headers, expires_at <= now() AS expired
       FROM idempotency_records
       WHERE principal_id = $1 AND key = $2
       FOR UPDATE`,
      [input.principalId, input.key],
    );

    const existing = record.rows[0];
    if (!existing) {
      throw new Error("Failed to reserve idempotency key.");
    }

    if (existing.expired) {
      await client.query(
        `UPDATE idempotency_records
         SET request_hash = $3, method = $4, path = $5,
             response_status = NULL, response_body = NULL, response_headers = NULL,
             created_at = now(), expires_at = now() + interval '24 hours'
         WHERE principal_id = $1 AND key = $2`,
        [
          input.principalId,
          input.key,
          input.requestHash,
          input.method.toUpperCase(),
          input.path,
        ],
      );
    } else if (
      existing.request_hash !== input.requestHash ||
      existing.method !== input.method.toUpperCase() ||
      existing.path !== input.path
    ) {
      throw new IdempotencyConflictError(
        "This Idempotency-Key was already used for a different request.",
      );
    } else if (existing.response_status !== null) {
      const replay = {
        status: existing.response_status,
        body: responseSchema.parse(existing.response_body),
        headers: existing.response_headers ?? {},
      };
      await client.query("COMMIT");
      return replay;
    }

    const result = await operation(client);
    if (result.status < 200 || result.status >= 300) {
      throw new Error("Idempotent operations must return a successful status.");
    }

    const body = responseSchema.parse(result.body);
    const headers = Object.fromEntries(
      Object.entries(result.headers ?? {}).filter(([name]) =>
        ["cache-control", "content-type", "etag", "location"].includes(
          name.toLowerCase(),
        ),
      ),
    );
    await client.query(
      `UPDATE idempotency_records
       SET response_status = $3, response_body = $4, response_headers = $5
       WHERE principal_id = $1 AND key = $2`,
      [
        input.principalId,
        input.key,
        result.status,
        JSON.stringify(body),
        JSON.stringify(headers),
      ],
    );
    await client.query("COMMIT");
    return { ...result, body, headers };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
