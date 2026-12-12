import { Client, type Pool } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getDb } from "../src/client";

const globalForDb = globalThis as typeof globalThis & { knabjamPool?: Pool };

afterEach(async () => {
  await globalForDb.knabjamPool?.end();
  delete globalForDb.knabjamPool;
  vi.unstubAllEnvs();
});

describe("database TLS configuration", () => {
  it("uses the supplied CA with certificate and hostname verification", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://user:pass@db.example.test:6543/postgres");
    vi.stubEnv("DATABASE_CA_CERT", "test CA");
    getDb();

    expect(globalForDb.knabjamPool).toBeDefined();
    const client = new Client(globalForDb.knabjamPool!.options);
    expect(client.ssl).toEqual({ ca: "test CA", rejectUnauthorized: true });
  });

  it.each(["ssl", "sslmode", "sslcert", "sslkey", "sslrootcert", "sslnegotiation", "uselibpqcompat"])(
    "rejects a conflicting %s connection-string parameter",
    (parameter) => {
      vi.stubEnv("DATABASE_URL", `postgresql://user:pass@db.example.test/postgres?${parameter}=disable`);
      vi.stubEnv("DATABASE_CA_CERT", "test CA");
      expect(() => getDb()).toThrow("DATABASE_URL must not contain SSL parameters when DATABASE_CA_CERT is set.");
    },
  );

  it("rejects an empty CA instead of silently falling back", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://user:pass@db.example.test/postgres");
    vi.stubEnv("DATABASE_CA_CERT", " ");
    expect(() => getDb()).toThrow();
  });

  it("preserves existing connection-string SSL behavior without a CA", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://user:pass@db.example.test/postgres?sslmode=verify-full");
    vi.stubEnv("DATABASE_CA_CERT", undefined);
    getDb();
    expect(globalForDb.knabjamPool).toBeDefined();
    expect(new Client(globalForDb.knabjamPool!.options).ssl).toEqual({});
  });
});
