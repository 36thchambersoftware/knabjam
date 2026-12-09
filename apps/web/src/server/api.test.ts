import { describe, expect, it } from "vitest";
import { app } from "./api";

describe("versioned API foundation", () => {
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
      info: { title: "Knabjam API" },
    });
    expect(document).toHaveProperty("paths./api/v1/health.get");
  });

  it("fails closed when the distributed limiter is not configured", async () => {
    const response = await app.request("/api/v1/does-not-exist");
    const body: unknown = await response.json();

    expect(response.status).toBe(503);
    expect(response.headers.get("content-type")).toContain(
      "application/problem+json",
    );
    expect(body).toMatchObject({
      title: "Rate limiting unavailable",
      status: 503,
    });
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
});
