import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { z } from "zod";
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

    const ca = process.env.DATABASE_CA_CERT;
    if (ca !== undefined) {
      const url = new URL(connectionString);
      const sslParameters = ["ssl", "sslmode", "sslcert", "sslkey", "sslrootcert", "sslnegotiation", "uselibpqcompat"];
      if (sslParameters.some((parameter) => url.searchParams.has(parameter))) {
        throw new Error("DATABASE_URL must not contain SSL parameters when DATABASE_CA_CERT is set.");
      }
    }

    globalForDb.knabjamPool = new Pool({
      connectionString,
      ...(ca !== undefined && { ssl: { ca: z.string().trim().min(1).parse(ca), rejectUnauthorized: true } }),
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
