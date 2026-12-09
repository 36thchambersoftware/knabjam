import { afterEach, expect, it, vi } from "vitest";

vi.mock("@knabjam/config", () => ({
  getAuthEnv: () => ({
    TWILIO_ACCOUNT_SID: "test-account",
    TWILIO_AUTH_TOKEN: "test-token",
    TWILIO_VERIFY_SERVICE_SID: "test-service",
  }),
}));

import { sendPhoneVerification } from "./twilio-verify";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("logs the Twilio status without logging verification details", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
    JSON.stringify({ code: 12345, message: "private details" }),
    { status: 403 },
  )));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});

  await expect(sendPhoneVerification("+14155550123")).rejects.toThrow(
    "Twilio Verify could not start a verification (403).",
  );
  expect(log).toHaveBeenCalledWith(
    "Twilio Verify could not start a verification",
    { status: 403, code: 12345 },
  );
});

it("preserves the error status when Twilio returns invalid JSON", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("invalid", { status: 502 })));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});

  await expect(sendPhoneVerification("+14155550123")).rejects.toThrow(
    "Twilio Verify could not start a verification (502).",
  );
  expect(log).toHaveBeenCalledWith(
    "Twilio Verify could not start a verification",
    { status: 502 },
  );
});
