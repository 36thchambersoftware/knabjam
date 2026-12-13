import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const useSession = vi.hoisted(() => vi.fn());

vi.mock("../lib/auth-client", () => ({
  authClient: { useSession },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

import { PhoneVerificationForm } from "./phone-verification-form";

describe("phone verification", () => {
  beforeEach(() => {
    useSession.mockReset();
  });

  it("does not ask an already verified user to verify their phone again", () => {
    useSession.mockReturnValue({
      data: { user: { phoneNumberVerified: true } },
      error: null,
      isPending: false,
    });
    const html = renderToStaticMarkup(createElement(PhoneVerificationForm));
    expect(html).toContain("already verified");
    expect(html).toContain("Continue to Nabjam");
    expect(html).toContain('href="/"');
    expect(html).not.toContain("Text me a code");
  });

  it("still asks an unverified user to verify their phone", () => {
    useSession.mockReturnValue({
      data: { user: { phoneNumberVerified: false } },
      error: null,
      isPending: false,
    });
    const html = renderToStaticMarkup(createElement(PhoneVerificationForm));
    expect(html).toContain("Text me a code");
    expect(html).not.toContain("already verified");
  });

  it("allows retry when checking the session fails", () => {
    useSession.mockReturnValue({ data: null, error: { status: 503 }, isPending: false });
    const html = renderToStaticMarkup(createElement(PhoneVerificationForm));
    expect(html).toContain("Could not check sign-in.");
    expect(html).toContain("Retry");
    expect(html).not.toContain("Go to sign in");
  });
});
