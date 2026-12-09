import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const globalForDb = globalThis as typeof globalThis & {
  knabjamPool?: Pool;
};

function getPool() {
  if (!globalForDb.knabjamPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL is required to connect to Postgres.");
    }

    globalForDb.knabjamPool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 5_000,
    });
  }
  return globalForDb.knabjamPool;
}

export function getDb() {
  return drizzle({ client: getPool(), schema });
}

export function getPoolClient() {
  return getPool().connect();
}

export type { PoolClient } from "pg";
