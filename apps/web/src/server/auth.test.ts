import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@knabjam/config", () => ({
  getAuthEnv: () => ({
    APP_URL: process.env.APP_URL ?? "http://localhost:3000",
    PREVIEW_AUTH_ORIGIN: process.env.PREVIEW_AUTH_ORIGIN,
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
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("initializes with the configured database schema", async () => {
    await expect(createAuth().$context).resolves.toBeDefined();
  });

  it("does not log auth library messages or errors containing sensitive data", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const context = await createAuth().$context;
    const sensitive = "private-test-value";

    context.logger.error(`Failed query: ${sensitive}`, new Error(sensitive));
    context.logger.error("Failed to read session from database", new Error(sensitive));
    context.logger.warn(`Invalid value: ${sensitive}`);

    expect(consoleError).toHaveBeenCalledTimes(2);
    expect(consoleError.mock.calls).toEqual([
      ["Authentication library event"],
      ["Failed to read session from database"],
    ]);
    expect(consoleWarn).toHaveBeenCalledWith("Authentication library event");
  });

  it("trusts only the current Preview deployment and branch origins", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_URL", "knabjam-abc.vercel.app");
    vi.stubEnv("VERCEL_BRANCH_URL", "knabjam-git-test.vercel.app");
    const context = await createAuth().$context;
    expect(context.isTrustedOrigin("https://knabjam-abc.vercel.app")).toBe(true);
    expect(context.isTrustedOrigin("https://knabjam-git-test.vercel.app")).toBe(true);
    expect(context.isTrustedOrigin("https://other.vercel.app")).toBe(false);
  });

  it("does not trust Preview origins in production", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_URL", "knabjam-abc.vercel.app");
    vi.stubEnv("VERCEL_BRANCH_URL", "knabjam-git-test.vercel.app");
    vi.stubEnv("PREVIEW_AUTH_ORIGIN", "https://preview.nabjam.app");
    const context = await createAuth().$context;
    expect(context.isTrustedOrigin("http://localhost:3000")).toBe(true);
    expect(context.isTrustedOrigin("https://knabjam-git-test.vercel.app")).toBe(false);
    expect(context.isTrustedOrigin("https://preview.nabjam.app")).toBe(false);
  });

  it("allows only configured Preview hosts when using a custom Preview origin", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_URL", "knabjam-abc.vercel.app");
    vi.stubEnv("VERCEL_BRANCH_URL", "knabjam-git-test.vercel.app");
    vi.stubEnv("PREVIEW_AUTH_ORIGIN", "https://preview.nabjam.app");
    const auth = createAuth();
    const context = await auth.$context;
    expect(context.isTrustedOrigin("https://preview.nabjam.app")).toBe(true);
    expect(context.isTrustedOrigin("https://knabjam-abc.vercel.app")).toBe(true);
    expect(context.isTrustedOrigin("https://other.vercel.app")).toBe(false);
    await expect(auth.api.ok({
      headers: new Headers({ host: "preview.nabjam.app" }),
    })).resolves.toEqual({ ok: true });
    await expect(auth.api.ok({
      headers: new Headers({ host: "other.vercel.app" }),
    })).rejects.toThrow("not in the allowed hosts list");
  });

  it("trusts localhost in development even with Preview environment variables", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("APP_URL", "https://knabjam.example.com");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_URL", "knabjam-abc.vercel.app");
    const context = await createAuth().$context;
    expect(context.isTrustedOrigin("http://localhost:3000")).toBe(true);
    expect(context.isTrustedOrigin("https://knabjam-abc.vercel.app")).toBe(false);
  });

  it("fails closed when the Preview deployment hostname is absent or invalid", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_URL", "");
    expect(() => createAuth()).toThrow("VERCEL_URL is required");
    vi.stubEnv("VERCEL_URL", "example.com/path");
    expect(() => createAuth()).toThrow("Invalid Vercel Preview hostname");
    vi.stubEnv("VERCEL_URL", "knabjam-abc.vercel.app");
    vi.stubEnv("VERCEL_BRANCH_URL", "other.example.com");
    expect(() => createAuth()).toThrow("Invalid Vercel Preview hostname");
  });
});
