import { describe, expect, it } from "vitest";
import { hashRequest } from "../src/idempotency";

describe("idempotency request fingerprints", () => {
  it("is stable for the same request and separates method, path, and body", () => {
    const original = hashRequest("post", "/api/v1/trades", '{"offer":1}');

    expect(hashRequest("POST", "/api/v1/trades", '{"offer":1}')).toBe(original);
    expect(hashRequest("PUT", "/api/v1/trades", '{"offer":1}')).not.toBe(original);
    expect(hashRequest("POST", "/api/v1/orders", '{"offer":1}')).not.toBe(original);
    expect(hashRequest("POST", "/api/v1/trades", '{"offer":2}')).not.toBe(original);
  });
});
