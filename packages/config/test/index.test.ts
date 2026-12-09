import { afterEach, describe, expect, it, vi } from "vitest";
import { getAuthEnv, parseServerEnv } from "../src/index";

const validEnv = {
  APP_URL: "http://localhost:3000",
  BETTER_AUTH_SECRET: "a".repeat(32),
  DATABASE_URL: "postgresql://postgres:postgres@localhost:54322/postgres",
  EMAIL_FROM: "Nabjam <onboarding@resend.dev>",
  NODE_ENV: "test",
  RESEND_API_KEY: "re_test",
  TWILIO_ACCOUNT_SID: `AC${"a".repeat(32)}`,
  TWILIO_AUTH_TOKEN: "twilio-test-token",
  TWILIO_VERIFY_SERVICE_SID: `VA${"b".repeat(32)}`,
  UPSTASH_REDIS_REST_TOKEN: "upstash-test-token",
  UPSTASH_REDIS_REST_URL: "https://example.upstash.io",
};

describe("server environment validation", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("accepts a complete configuration", () => {
    expect(parseServerEnv(validEnv).NODE_ENV).toBe("test");
  });

  it("rejects malformed or missing provider credentials", () => {
    const invalid = { ...validEnv, TWILIO_ACCOUNT_SID: "not-a-sid" };
    expect(() => parseServerEnv(invalid)).toThrow();
  });

  it("only accepts an HTTPS origin for the custom Preview auth origin", () => {
    for (const [key, value] of Object.entries(validEnv)) vi.stubEnv(key, value);
    vi.stubEnv("PREVIEW_AUTH_ORIGIN", "https://preview.nabjam.app/");
    expect(getAuthEnv().PREVIEW_AUTH_ORIGIN).toBe("https://preview.nabjam.app");
    for (const value of ["http://preview.nabjam.app", "https://preview.nabjam.app/path", "https://user@preview.nabjam.app", "https://preview.nabjam.app?x=1"]) {
      vi.stubEnv("PREVIEW_AUTH_ORIGIN", value);
      expect(() => getAuthEnv()).toThrow();
    }
  });
});
