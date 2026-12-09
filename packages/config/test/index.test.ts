import { describe, expect, it } from "vitest";
import { parseServerEnv } from "../src/index";

const validEnv = {
  APP_URL: "http://localhost:3000",
  BETTER_AUTH_SECRET: "a".repeat(32),
  DATABASE_URL: "postgresql://postgres:postgres@localhost:54322/postgres",
  EMAIL_FROM: "Knabjam <onboarding@resend.dev>",
  NODE_ENV: "test",
  RESEND_API_KEY: "re_test",
  TWILIO_ACCOUNT_SID: `AC${"a".repeat(32)}`,
  TWILIO_AUTH_TOKEN: "twilio-test-token",
  TWILIO_VERIFY_SERVICE_SID: `VA${"b".repeat(32)}`,
  UPSTASH_REDIS_REST_TOKEN: "upstash-test-token",
  UPSTASH_REDIS_REST_URL: "https://example.upstash.io",
};

describe("server environment validation", () => {
  it("accepts a complete configuration", () => {
    expect(parseServerEnv(validEnv).NODE_ENV).toBe("test");
  });

  it("rejects malformed or missing provider credentials", () => {
    const invalid = { ...validEnv, TWILIO_ACCOUNT_SID: "not-a-sid" };
    expect(() => parseServerEnv(invalid)).toThrow();
  });
});
