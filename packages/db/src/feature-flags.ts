import type { PoolClient } from "pg";
import { z } from "zod";
import { appendAuditEntry } from "./outbox";

const featureFlagInput = z.object({
  key: z.string().regex(/^[a-z0-9][a-z0-9._-]{1,63}$/),
  enabled: z.boolean(),
  actorUserId: z.string().min(1),
  reason: z.string().trim().min(1).max(500),
});

export async function publishFeatureFlag(
  tx: PoolClient,
  input: z.input<typeof featureFlagInput>,
): Promise<{ key: string; enabled: boolean; version: number }> {
  const flag = featureFlagInput.parse(input);
  const lockKey = `global:feature-flag:${flag.key}`;

  await tx.query(
    "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
    [lockKey],
  );
  const current = await tx.query<{ version: number | null }>(
    `SELECT max(version) AS version
     FROM config_versions
     WHERE scope = 'global' AND scope_id = '' AND config_key = $1`,
    [flag.key],
  );
  const version = (current.rows[0]?.version ?? 0) + 1;
  const recorded = await tx.query<{ id: string }>(
    `INSERT INTO config_versions
      (scope, scope_id, config_key, version, value, actor_user_id, reason)
     VALUES ('global', '', $1, $2, $3, $4, $5)
     RETURNING id`,
    [flag.key, version, JSON.stringify({ enabled: flag.enabled }), flag.actorUserId, flag.reason],
  );
  const configVersionId = recorded.rows[0]?.id;
  if (!configVersionId) {
    throw new Error("Failed to record feature flag configuration version.");
  }

  await tx.query(
    `INSERT INTO feature_flags (key, enabled, config_version_id, updated_at)
     VALUES ($1, $2, $3, now())
     ON CONFLICT (key)
     DO UPDATE SET enabled = EXCLUDED.enabled,
                   config_version_id = EXCLUDED.config_version_id,
                   updated_at = now()`,
    [flag.key, flag.enabled, configVersionId],
  );
  await appendAuditEntry(tx, {
    actorUserId: flag.actorUserId,
    action: "feature_flag.updated",
    resourceType: "feature_flag",
    resourceId: flag.key,
    reason: flag.reason,
    metadata: { enabled: flag.enabled, version },
  });

  return { key: flag.key, enabled: flag.enabled, version };
}
