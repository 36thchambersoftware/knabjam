import { getOutboxEnv } from "@knabjam/config";
import { processOutbox, type OutboxHandlers } from "@knabjam/db";
import { Receiver, SignatureError } from "@upstash/qstash";

export const runtime = "nodejs";

// TODO(phase-1): Register transactional consumers when domain events exist.
const handlers: OutboxHandlers = {};

function unauthorized(reason: "missing_signature" | "destination_mismatch" | "invalid_signature") {
  console.warn("Outbox request rejected", { reason });
  return new Response("Unauthorized", { status: 401 });
}

function signatureFailure(error: SignatureError) {
  if (error.message.startsWith("invalid subject: ")) return "signed_url_mismatch";
  if (error.message.startsWith("body hash does not match, ")) return "body_mismatch";
  return "signature_or_claim_failure";
}

function signedUrlDifference(error: SignatureError, expected: string) {
  const prefix = "invalid subject: ";
  const suffix = `, want: ${expected}`;
  if (!error.message.startsWith(prefix) || !error.message.endsWith(suffix)) return "unavailable";
  const subject = error.message.slice(prefix.length, -suffix.length);
  let actualUrl: URL;
  try {
    actualUrl = new URL(subject);
  } catch {
    return "non_url";
  }
  const expectedUrl = new URL(expected);
  if (actualUrl.protocol !== expectedUrl.protocol) return "protocol";
  if (actualUrl.host !== expectedUrl.host) return "host";
  if (actualUrl.pathname !== expectedUrl.pathname) return "path";
  if (actualUrl.search !== expectedUrl.search) return "query";
  if (actualUrl.hash !== expectedUrl.hash) return "fragment";
  return actualUrl.href === expectedUrl.href ? "formatting" : "other";
}

export async function POST(request: Request) {
  const signature = request.headers.get("upstash-signature");
  if (!signature) return unauthorized("missing_signature");

  try {
    const env = getOutboxEnv();
    if (new URL(request.url).href !== new URL(env.QSTASH_OUTBOX_URL).href) {
      return unauthorized("destination_mismatch");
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
        const category = signatureFailure(error);
        console.warn("Outbox signature verification failed", {
          category,
          ...(category === "signed_url_mismatch" && { difference: signedUrlDifference(error, env.QSTASH_OUTBOX_URL) }),
        });
        return unauthorized("invalid_signature");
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
  } catch {
    console.error("Outbox worker unavailable");
    return new Response("Outbox worker unavailable", { status: 503 });
  }
}
