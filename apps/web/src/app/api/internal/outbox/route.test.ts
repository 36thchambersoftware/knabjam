import { createHash, createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const processOutbox = vi.hoisted(() => vi.fn());
vi.mock("@knabjam/db", () => ({ processOutbox }));

import { POST } from "./route";

const signingKey = "test-signing-key-with-enough-entropy";
const endpoint = "https://example.test/api/internal/outbox";

function signature(body: string, subject = endpoint, key = signingKey) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({
    iss: "Upstash",
    sub: subject,
    exp: Math.floor(Date.now() / 1000) + 60,
    body: createHash("sha256").update(body).digest("base64url"),
  })).toString("base64url");
  const data = `${header}.${payload}`;
  return `${data}.${createHmac("sha256", key).update(data).digest("base64url")}`;
}

describe("outbox scheduled endpoint", () => {
  beforeEach(() => {
    vi.stubEnv("QSTASH_CURRENT_SIGNING_KEY", signingKey);
    vi.stubEnv("QSTASH_NEXT_SIGNING_KEY", "another-test-signing-key");
    vi.stubEnv("QSTASH_OUTBOX_URL", endpoint);
    processOutbox.mockReset();
    processOutbox.mockResolvedValue({ delivered: 0, failed: 0, unhandled: false });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("rejects missing signatures and signatures for a different endpoint", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await POST(new Request(endpoint, { method: "POST" }))).status).toBe(401);
    expect(log).toHaveBeenLastCalledWith("Outbox request rejected", { reason: "missing_signature" });
    const response = await POST(new Request(endpoint, {
      method: "POST",
      headers: { "upstash-signature": signature("", "https://example.test/other") },
    }));
    expect(response.status).toBe(401);
    expect(log).toHaveBeenCalledWith("Outbox signature verification failed", { category: "signed_url_mismatch", difference: "path" });
    expect(log).toHaveBeenLastCalledWith("Outbox request rejected", { reason: "invalid_signature" });
    expect(log).toHaveBeenCalledTimes(3);
    expect(processOutbox).not.toHaveBeenCalled();
  });

  it("processes a correctly signed request", async () => {
    const body = "{}";
    const response = await POST(new Request(endpoint, {
      method: "POST",
      body,
      headers: { "upstash-signature": signature(body) },
    }));
    expect(response.status).toBe(204);
    expect(processOutbox).toHaveBeenCalledOnce();
  });

  it("rejects a valid signature delivered to a different URL", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const url of ["https://other.example.test/api/internal/outbox", `${endpoint}?extra=1`]) {
      const response = await POST(new Request(url, {
        method: "POST",
        body: "{}",
        headers: { "upstash-signature": signature("{}") },
      }));
      expect(response.status).toBe(401);
      expect(log).toHaveBeenLastCalledWith("Outbox request rejected", { reason: "destination_mismatch" });
    }
    expect(log).toHaveBeenCalledTimes(2);
    expect(processOutbox).not.toHaveBeenCalled();
  });

  it("accepts the next signing key during rotation and rejects a modified body", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const rotated = await POST(new Request(endpoint, {
      method: "POST",
      body: "{}",
      headers: { "upstash-signature": signature("{}", endpoint, "another-test-signing-key") },
    }));
    expect(rotated.status).toBe(204);
    processOutbox.mockClear();
    const modified = await POST(new Request(endpoint, {
      method: "POST",
      body: '{"changed":true}',
      headers: { "upstash-signature": signature("{}") },
    }));
    expect(modified.status).toBe(401);
    expect(log).toHaveBeenCalledWith("Outbox signature verification failed", { category: "body_mismatch" });
    expect(processOutbox).not.toHaveBeenCalled();
  });

  it("reports a fixed category for signatures from an unexpected key", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const response = await POST(new Request(endpoint, {
      method: "POST",
      headers: { "upstash-signature": signature("", endpoint, "incorrect-key") },
    }));
    expect(response.status).toBe(401);
    expect(log).toHaveBeenCalledWith("Outbox signature verification failed", { category: "signature_or_claim_failure" });
    expect(log).toHaveBeenLastCalledWith("Outbox request rejected", { reason: "invalid_signature" });
    expect(log).toHaveBeenCalledTimes(2);
    expect(processOutbox).not.toHaveBeenCalled();
  });

  it("reports only the component that differs in a signed URL", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const [subject, difference] of [
      ["https://other.example.test/api/internal/outbox", "host"],
      [`${endpoint}?private=value`, "query"],
      ["https://EXAMPLE.test/api/internal/outbox", "formatting"],
      ["not-a-url", "non_url"],
    ]) {
      log.mockClear();
      const response = await POST(new Request(endpoint, {
        method: "POST",
        headers: { "upstash-signature": signature("", subject) },
      }));
      expect(response.status).toBe(401);
      expect(log).toHaveBeenNthCalledWith(1, "Outbox signature verification failed", {
        category: "signed_url_mismatch",
        difference,
      });
      expect(log).toHaveBeenNthCalledWith(2, "Outbox request rejected", { reason: "invalid_signature" });
      expect(log).toHaveBeenCalledTimes(2);
    }
    expect(processOutbox).not.toHaveBeenCalled();
  });

  it("returns an error when events cannot be handled", async () => {
    processOutbox.mockResolvedValue({ delivered: 0, failed: 0, unhandled: true });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await POST(new Request(endpoint, {
      method: "POST",
      headers: { "upstash-signature": signature("") },
    }));
    expect(response.status).toBe(503);
  });

  it("does not acknowledge database failures", async () => {
    const error = new Error("private message");
    error.name = "private error name";
    processOutbox.mockRejectedValue(error);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await POST(new Request(endpoint, {
      method: "POST",
      headers: { "upstash-signature": signature("") },
    }));
    expect(response.status).toBe(503);
    expect(log).toHaveBeenCalledWith("Outbox worker unavailable");
  });
});
