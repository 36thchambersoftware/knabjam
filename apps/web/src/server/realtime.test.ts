import { exportJWK, generateKeyPair, jwtVerify } from "jose";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  session: null as null | { user: { id: string }; session: { expiresAt: Date } },
  identities: [] as { subject: string }[],
  select: vi.fn(),
}));

vi.mock("./auth", () => ({
  createAuth: () => ({
    api: { getSession: async () => state.session },
  }),
}));

vi.mock("@knabjam/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@knabjam/db")>();
  return {
    ...actual,
    getDb: () => ({
      select: state.select,
    }),
  };
});

vi.mock("@upstash/redis", () => ({ Redis: class Redis {} }));
vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class Ratelimit {
    static slidingWindow() { return {}; }
    async limit() {
      return { limit: 100, remaining: 99, reset: Date.now() + 60_000, success: true };
    }
  },
}));

import { app } from "./api";

describe("Realtime token endpoint", () => {
  const subject = "c8331529-7d48-4aa3-abf1-ce030834e4c4";
  let publicKey: CryptoKey;
  let signingJwk: string;

  beforeAll(async () => {
    const keys = await generateKeyPair("ES256", { extractable: true });
    publicKey = keys.publicKey;
    signingJwk = JSON.stringify({ ...await exportJWK(keys.privateKey), kid: "test-key" });
  });

  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.com");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
    vi.stubEnv("SUPABASE_REALTIME_SIGNING_JWK", signingJwk);
    state.session = {
      user: { id: "better-auth-id" },
      session: { expiresAt: new Date(Date.now() + 60_000) },
    };
    state.identities = [{ subject }];
    state.select.mockReset().mockReturnValue({
      from: () => ({ where: () => ({ limit: async () => state.identities }) }),
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("signs a non-cacheable token for the mapped user bounded by session expiry", async () => {
    const response = await app.request("/api/v1/realtime/token");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json() as { token: string; expiresAt: number };
    const { payload, protectedHeader } = await jwtVerify(body.token, publicKey, {
      algorithms: ["ES256"],
      audience: "authenticated",
    });
    expect(protectedHeader).toMatchObject({ alg: "ES256", kid: "test-key" });
    expect(payload).toMatchObject({ sub: subject, role: "authenticated", exp: body.expiresAt });
    expect(body.expiresAt).toBe(Math.floor(state.session!.session.expiresAt.getTime() / 1000));
    expect(body.expiresAt - payload.iat!).toBeLessThanOrEqual(300);
  });

  it("does not issue a token without a session", async () => {
    state.session = null;
    const response = await app.request("/api/v1/realtime/token");
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(state.select).not.toHaveBeenCalled();
  });

  it("caps token lifetime at five minutes", async () => {
    state.session!.session.expiresAt = new Date(Date.now() + 3_600_000);
    const response = await app.request("/api/v1/realtime/token");
    const body = await response.json() as { token: string; expiresAt: number };
    const { payload } = await jwtVerify(body.token, publicKey);
    expect(payload.exp! - payload.iat!).toBe(300);
  });

  it.each(["missing identity", "invalid key", "expired session"])(
    "fails closed with %s",
    async (failure) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      if (failure === "missing identity") state.identities = [];
      if (failure === "invalid key") vi.stubEnv("SUPABASE_REALTIME_SIGNING_JWK", "{}");
      if (failure === "expired session") state.session!.session.expiresAt = new Date(0);
      const response = await app.request("/api/v1/realtime/token");
      expect(response.status).toBe(500);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.text()).not.toContain("token");
    },
  );
});
