import { handle } from "@hono/vercel";
import { OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import { getRateLimitEnv } from "@knabjam/config";
import { Redis } from "@upstash/redis";
import { Ratelimit } from "@upstash/ratelimit";
import { randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { getDb, user } from "@knabjam/db";
import { eq } from "drizzle-orm";
import { createAuth } from "./auth";
import { issueRealtimeToken } from "./realtime";

type ApiEnv = {
  Variables: {
    requestId: string;
  };
};

const app = new OpenAPIHono<ApiEnv>().basePath("/api");
let limiter: Ratelimit | undefined;

const safeErrorCodes = new Set([
  "08001", "08006", "28000", "28P01", "3D000", "42501", "42P01", "53300", "57P03", "XX000",
  "EAI_AGAIN", "ECONNABORTED", "ECONNREFUSED", "ECONNRESET", "ENETUNREACH", "ENOTFOUND", "ETIMEDOUT",
  "CERT_HAS_EXPIRED", "DEPTH_ZERO_SELF_SIGNED_CERT", "ERR_TLS_CERT_ALTNAME_INVALID",
  "SELF_SIGNED_CERT_IN_CHAIN", "UNABLE_TO_GET_ISSUER_CERT_LOCALLY", "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
]);

const safeConfigFields = new Set([
  "APP_URL", "DATABASE_URL", "NODE_ENV", "PREVIEW_AUTH_ORIGIN", "BETTER_AUTH_SECRET",
  "EMAIL_FROM", "RESEND_API_KEY", "TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN",
  "TWILIO_VERIFY_SERVICE_SID",
]);

export function safeErrorDiagnostic(error: unknown): string | undefined {
  let current = error;
  let queryFailed = false;
  for (let depth = 0; depth < 4 && current instanceof Error; depth++) {
    if (current instanceof z.ZodError) {
      const field = current.issues[0]?.path[0];
      return typeof field === "string" && safeConfigFields.has(field)
        ? `CONFIG_INVALID_${field}`
        : "CONFIG_VALIDATION_FAILED";
    }
    if (current.message === "Invalid Vercel Preview hostname.") {
      return "PREVIEW_HOST_INVALID";
    }
    if (current.message === "VERCEL_URL is required for Preview authentication.") {
      return "PREVIEW_HOST_MISSING";
    }
    if (current.message === "DATABASE_URL must not contain SSL parameters when DATABASE_CA_CERT is set.") {
      return "DATABASE_TLS_CONFIG_CONFLICT";
    }
    if (
      current.message.startsWith('Host "') &&
      current.message.includes('" is not in the allowed hosts list.')
    ) {
      return "AUTH_HOST_NOT_ALLOWED";
    }
    if (current.message.startsWith("Could not determine host from request headers.")) {
      return "AUTH_HOST_UNAVAILABLE";
    }
    if (current.message === "Connection terminated due to connection timeout" ||
      current.message === "timeout exceeded when trying to connect") {
      return "DATABASE_CONNECTION_TIMEOUT";
    }
    if (current.message.startsWith("Failed query:")) queryFailed = true;
    const code: unknown = Reflect.get(current, "code");
    if (typeof code === "string" && safeErrorCodes.has(code)) return code;
    current = current.cause;
  }
  return queryFailed ? "DATABASE_QUERY_FAILED" : undefined;
}

function problemResponse(
  status: number,
  title: string,
  detail: string,
  requestId: string,
  headers: Record<string, string> = {},
) {
  return new Response(
    JSON.stringify({
      type: `https://knabjam.com/problems/${status}`,
      title,
      status,
      detail,
      instance: requestId,
      requestId,
    }),
    {
      status,
      headers: {
        "Content-Type": "application/problem+json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Request-ID": requestId,
        ...headers,
      },
    },
  );
}

function getRateLimiter() {
  if (!limiter) {
    const env = getRateLimitEnv();
    limiter = new Ratelimit({
      redis: new Redis({
        url: env.UPSTASH_REDIS_REST_URL,
        token: env.UPSTASH_REDIS_REST_TOKEN,
      }),
      limiter: Ratelimit.slidingWindow(100, "1 m"),
      prefix: "knabjam:api:v1",
    });
  }
  return limiter;
}

app.use("*", async (c, next) => {
  const requestId = randomUUID();
  c.set("requestId", requestId);
  c.header("X-Request-ID", requestId);

  const path = c.req.path;
  if (
    (!path.startsWith("/api/v1/") && !path.startsWith("/api/auth/")) ||
    path === "/api/v1/health" ||
    path === "/api/v1/openapi.json"
  ) {
    await next();
    return;
  }

  try {
    const untrustedClientIp =
      c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
      (process.env.NODE_ENV === "development" ? "127.0.0.1" : undefined);
    const clientIp = untrustedClientIp && isIP(untrustedClientIp)
      ? untrustedClientIp
      : undefined;
    if (!clientIp) {
      return problemResponse(
        503,
        "Rate limiting unavailable",
        "A trusted client IP is required for this API route.",
        requestId,
      );
    }

    const result = await getRateLimiter().limit(`ip:${clientIp}`);
    const resetAfter = Math.max(
      1,
      Math.ceil((result.reset - Date.now()) / 1000),
    );
    c.header("RateLimit-Limit", String(result.limit));
    c.header("RateLimit-Remaining", String(result.remaining));
    c.header("RateLimit-Reset", String(resetAfter));
    if (!result.success) {
      return problemResponse(
        429,
        "Too many requests",
        "Please wait before retrying this request.",
        requestId,
        { "Retry-After": String(resetAfter) },
      );
    }
  } catch {
    console.error("API rate limiter failed", { requestId });
    return problemResponse(
      503,
      "Rate limiting unavailable",
      "This API route is temporarily unavailable.",
      requestId,
    );
  }

  await next();
});

app.onError((error, c) => {
  const requestId = c.get("requestId");
  console.error("API request failed", {
    requestId,
    diagnostic: safeErrorDiagnostic(error),
  });
  return problemResponse(
    500,
    "Internal Server Error",
    "The request could not be completed.",
    requestId,
  );
});

app.notFound((c) =>
  problemResponse(
    404,
    "Not Found",
    "No API route matches this request.",
    c.get("requestId"),
  ),
);

const healthRoute = createRoute({
  method: "get",
  path: "/v1/health",
  tags: ["System"],
  summary: "Check API liveness",
  responses: {
    200: {
      description: "The API process is responsive.",
      content: {
        "application/json": {
          schema: z.object({
            status: z.literal("ok"),
            requestId: z.string().uuid(),
          }),
        },
      },
    },
  },
});

app.openapi(healthRoute, (c) =>
  c.json({ status: "ok" as const, requestId: c.get("requestId") }),
);

let authInstance: ReturnType<typeof createAuth> | undefined;

function getAuth() {
  authInstance ??= createAuth();
  return authInstance;
}

const realtimeTokenRoute = createRoute({
  method: "get",
  path: "/v1/realtime/token",
  tags: ["System"],
  summary: "Issue a short-lived Realtime token for the current session",
  responses: {
    200: {
      description: "A short-lived token; do not cache.",
      content: {
        "application/json": {
          schema: z.object({ token: z.string(), expiresAt: z.number().int() }),
        },
      },
    },
    401: { description: "A valid session is required." },
  },
});

app.openapi(realtimeTokenRoute, async (c) => {
  c.header("Cache-Control", "no-store");
  const currentSession = await getAuth().api.getSession({
    headers: c.req.raw.headers,
    query: { disableCookieCache: true },
  });
  if (!currentSession) {
    return c.json({ error: "Authentication required" }, 401);
  }

  const [identity] = await getDb()
    .select({ subject: user.realtimeSubject })
    .from(user)
    .where(eq(user.id, currentSession.user.id))
    .limit(1);
  if (!identity) throw new Error("Session user has no Realtime identity.");

  return c.json(await issueRealtimeToken(identity.subject, currentSession.session.expiresAt), 200);
});

app.doc("/v1/openapi.json", {
  openapi: "3.1.0",
  info: {
    title: "Nabjam API",
    version: "1.0.0",
    description: "The versioned API used by Nabjam clients and integrations.",
  },
  servers: [{ url: "/api" }],
});

app.all("/auth/*", (c) => {
  return getAuth().handler(c.req.raw);
});

export type ApiApp = typeof app;
export { app };
export const GET = handle(app);
export const POST = handle(app);
export const PUT = handle(app);
export const PATCH = handle(app);
export const DELETE = handle(app);
