import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const useSession = vi.hoisted(() => vi.fn());

vi.mock("../lib/auth-client", () => ({
  authClient: { useSession, signOut: vi.fn() },
}));

import { AccountNav } from "./account-nav";

describe("account navigation", () => {
  beforeEach(() => {
    useSession.mockReset();
  });

  it("shows sign in to a signed-out visitor", () => {
    useSession.mockReturnValue({ data: null, error: null, isPending: false });
    const html = renderToStaticMarkup(createElement(AccountNav));
    expect(html).toContain('href="/sign-in"');
    expect(html).not.toContain("Sign out");
  });

  it("shows sign out and phone verification for an unverified session", () => {
    useSession.mockReturnValue({
      data: { user: { phoneNumberVerified: false } },
      error: null,
      isPending: false,
    });
    const html = renderToStaticMarkup(createElement(AccountNav));
    expect(html).toContain("Signed in");
    expect(html).toContain("Sign out");
    expect(html).toContain('href="/verify-phone"');
    expect(html).not.toContain('href="/sign-in"');
  });

  it("does not ask a verified user to verify their phone again", () => {
    useSession.mockReturnValue({
      data: { user: { phoneNumberVerified: true } },
      error: null,
      isPending: false,
    });
    const html = renderToStaticMarkup(createElement(AccountNav));
    expect(html).toContain("Sign out");
    expect(html).not.toContain('href="/verify-phone"');
  });

  it("reports an unavailable session instead of treating it as signed out", () => {
    useSession.mockReturnValue({ data: null, error: { status: 503 }, isPending: false });
    const html = renderToStaticMarkup(createElement(AccountNav));
    expect(html).toContain("Could not check sign-in.");
    expect(html).toContain("Retry");
    expect(html).not.toContain('href="/sign-in"');
  });
});
