import { describe, expect, it } from "vitest";
import { createContentSecurityPolicy } from "./proxy";

describe("createContentSecurityPolicy", () => {
  it("uses a nonce without unsafe inline scripts or eval in production", () => {
    const policy = createContentSecurityPolicy("test-nonce", false);

    expect(policy).toContain("script-src 'self' 'nonce-test-nonce' 'strict-dynamic'");
    expect(policy).toContain("style-src 'self' 'nonce-test-nonce'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("upgrade-insecure-requests");
    expect(policy).not.toContain("'unsafe-eval'");
    expect(policy).not.toContain("script-src 'self' 'unsafe-inline'");
  });

  it("allows development eval and inline styles only in development", () => {
    const policy = createContentSecurityPolicy("dev-nonce", true);

    expect(policy).toContain("'unsafe-eval'");
    expect(policy).toContain("style-src 'self' 'unsafe-inline'");
    expect(policy).not.toContain("style-src 'self' 'nonce-dev-nonce'");
    expect(policy).not.toContain("upgrade-insecure-requests");
  });
});
