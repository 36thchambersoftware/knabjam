import { getOutboxEnv } from "@knabjam/config";
import { processOutbox, type OutboxHandlers } from "@knabjam/db";
import { Receiver, SignatureError } from "@upstash/qstash";

export const runtime = "nodejs";

// TODO(phase-1): Register transactional consumers when domain events exist.
const handlers: OutboxHandlers = {};

export async function POST(request: Request) {
  const signature = request.headers.get("upstash-signature");
  if (!signature) return new Response("Unauthorized", { status: 401 });

  try {
    const env = getOutboxEnv();
    if (new URL(request.url).href !== new URL(env.QSTASH_OUTBOX_URL).href) {
      return new Response("Unauthorized", { status: 401 });
    }

    const body = await request.text();
    if (Buffer.byteLength(body, "utf8") > 1024) {
      return new Response("Request too large", { status: 413 });
    }

    const receiver = new Receiver({
      currentSigningKey: env.QSTASH_CURRENT_SIGNING_KEY,
      nextSigningKey: env.QSTASH_NEXT_SIGNING_KEY,
    });
    try {
      await receiver.verify({ signature, body, url: env.QSTASH_OUTBOX_URL });
    } catch (error) {
      if (error instanceof SignatureError) {
        return new Response("Unauthorized", { status: 401 });
      }
      throw error;
    }

    const result = await processOutbox(handlers);
    if (result.failed || result.unhandled) {
      console.error("Outbox processing incomplete", {
        failed: result.failed,
        unhandled: result.unhandled,
      });
      return new Response("Outbox processing incomplete", { status: 503 });
    }
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("Outbox worker unavailable", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return new Response("Outbox worker unavailable", { status: 503 });
  }
}
