import { afterEach, expect, it, vi } from "vitest";

const query = vi.hoisted(() => vi.fn());
const release = vi.hoisted(() => vi.fn());
vi.mock("../src/client", () => ({
  getPoolClient: vi.fn(async () => ({ query, release })),
}));

import { processOutbox } from "../src/outbox-delivery";

afterEach(() => {
  vi.restoreAllMocks();
  query.mockReset();
  release.mockReset();
});

it("does not log handler error details while scheduling a retry", async () => {
  query.mockImplementation(async (sql: string) => {
    if (sql.includes("SELECT e.id")) {
      return { rows: [{ id: "event-id", eventType: "test.event" }] };
    }
    if (sql.includes("SELECT EXISTS")) return { rows: [{ found: false }] };
    return { rows: [] };
  });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const error = new Error("private message");
  error.name = "private error name";

  const result = await processOutbox({
    "test.event": async () => { throw error; },
  }, 1);

  expect(result.failed).toBe(1);
  expect(log).toHaveBeenCalledWith("Outbox handler failed");
});
