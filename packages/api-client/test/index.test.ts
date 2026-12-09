import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiError, apiRequest } from "../src/index";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiRequest", () => {
  it("validates successful responses against the caller's schema", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ status: "ok" }),
      ),
    );

    await expect(
      apiRequest("/api/v1/health", z.object({ status: z.literal("ok") })),
    ).resolves.toEqual({ status: "ok" });
  });

  it("surfaces RFC problem details for unsuccessful responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            type: "https://knabjam.com/problems/429",
            title: "Too many requests",
            status: 429,
            detail: "Please wait before retrying.",
          }),
          { status: 429, headers: { "Content-Type": "application/problem+json" } },
        ),
      ),
    );

    await expect(
      apiRequest("/api/v1/health", z.object({ status: z.string() })),
    ).rejects.toMatchObject({
      name: "ApiError",
      status: 429,
      message: "Please wait before retrying.",
    } satisfies Partial<ApiError>);
  });

  it("rejects malformed successful response payloads", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ status: "not-ok" })),
    );

    await expect(
      apiRequest("/api/v1/health", z.object({ status: z.literal("ok") })),
    ).rejects.toThrow();
  });
});
