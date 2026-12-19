import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { app, safeErrorDiagnostic } from "./api";

app.get("/log-redaction-test", () => {
  const error = new Error("private message");
  error.name = "private error name";
  throw error;
});

describe("versioned API foundation", () => {
  it("reports allowlisted diagnostics without exposing error details", () => {
    const cause = Object.assign(new Error("private connection details"), { code: "28P01" });
    expect(safeErrorDiagnostic(new Error("Failed query: private parameters", { cause })))
      .toBe("28P01");
    expect(safeErrorDiagnostic(new Error('Host "private.example" is not in the allowed hosts list.')))
      .toBe("AUTH_HOST_NOT_ALLOWED");
    expect(safeErrorDiagnostic(new Error("Could not determine host from request headers.")))
      .toBe("AUTH_HOST_UNAVAILABLE");
    const tlsError = Object.assign(new Error("private connection details"), { code: "SELF_SIGNED_CERT_IN_CHAIN" });
    expect(safeErrorDiagnostic(new Error("Failed query: private parameters", { cause: tlsError })))
      .toBe("SELF_SIGNED_CERT_IN_CHAIN");
    expect(safeErrorDiagnostic(new Error("Failed query: private parameters")))
      .toBe("DATABASE_QUERY_FAILED");
    const configResult = z.object({ TWILIO_ACCOUNT_SID: z.string().regex(/^AC/) })
      .safeParse({ TWILIO_ACCOUNT_SID: "private value" });
    expect(configResult.success).toBe(false);
    if (!configResult.success) {
      expect(safeErrorDiagnostic(configResult.error)).toBe("CONFIG_INVALID_TWILIO_ACCOUNT_SID");
    }
    const otherResult = z.object({ private_field: z.string() }).safeParse({});
    expect(otherResult.success).toBe(false);
    if (!otherResult.success) {
      expect(safeErrorDiagnostic(otherResult.error)).toBe("CONFIG_VALIDATION_FAILED");
    }
    expect(safeErrorDiagnostic(new Error("Invalid Vercel Preview hostname.")))
      .toBe("PREVIEW_HOST_INVALID");
    expect(safeErrorDiagnostic(new Error("DATABASE_URL must not contain SSL parameters when DATABASE_CA_CERT is set.")))
      .toBe("DATABASE_TLS_CONFIG_CONFLICT");
    expect(safeErrorDiagnostic(new Error("private connection details"))).toBeUndefined();
  });

  it("serves liveness without external rate-limit credentials", async () => {
    const response = await app.request("/api/v1/health");
    const body: unknown = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toMatch(
      /^[0-9a-f-]{36}$/i,
    );
    expect(body).toMatchObject({ status: "ok" });
  });

  it("publishes an OpenAPI 3.1 document", async () => {
    const response = await app.request("/api/v1/openapi.json");
    const document: unknown = await response.json();

    expect(response.status).toBe(200);
    expect(document).toMatchObject({
      openapi: "3.1.0",
      info: { title: "Nabjam API" },
    });
    expect(document).toHaveProperty("paths./api/v1/health.get");
  });

  it("fails closed when the distributed limiter is not configured", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await app.request("/api/v1/does-not-exist", {
        headers: { "x-forwarded-for": "192.0.2.1" },
      });
      const body: unknown = await response.json();

      expect(response.status).toBe(503);
      expect(response.headers.get("content-type")).toContain(
        "application/problem+json",
      );
      expect(body).toMatchObject({
        title: "Rate limiting unavailable",
        status: 503,
      });
      expect(log).toHaveBeenCalledWith("API rate limiter failed", {
        requestId: expect.any(String),
      });
    } finally {
      log.mockRestore();
    }
  });

  it("uses problem details for unmatched routes", async () => {
    const response = await app.request("/api/not-found");
    const body: unknown = await response.json();

    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toContain(
      "application/problem+json",
    );
    expect(body).toMatchObject({ title: "Not Found", status: 404 });
  });

  it("does not log untrusted error names on API failures", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await app.request("/api/log-redaction-test");
      expect(response.status).toBe(500);
      expect(log).toHaveBeenCalledWith("API request failed", {
        requestId: expect.any(String),
        diagnostic: undefined,
      });
    } finally {
      log.mockRestore();
    }
  });
});
