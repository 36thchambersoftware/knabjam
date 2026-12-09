import { describe, expect, it, vi } from "vitest";

vi.mock("@knabjam/config", () => ({
  getAuthEnv: () => ({
    APP_URL: "http://localhost:3000",
    DATABASE_URL: "postgresql://localhost/knabjam",
    BETTER_AUTH_SECRET: "a-secure-test-secret-with-at-least-32-characters",
    EMAIL_FROM: "test@example.com",
    RESEND_API_KEY: "test",
    TWILIO_ACCOUNT_SID: `AC${"0".repeat(32)}`,
    TWILIO_AUTH_TOKEN: "test",
    TWILIO_VERIFY_SERVICE_SID: `VA${"0".repeat(32)}`,
  }),
}));

vi.mock("@knabjam/db", async (importOriginal) => ({
  ...await importOriginal<typeof import("@knabjam/db")>(),
  getDb: vi.fn(() => ({})),
}));

import { createAuth } from "./auth";

describe("authentication", () => {
  it("initializes with the configured database schema", async () => {
    await expect(createAuth().$context).resolves.toBeDefined();
  });
});
