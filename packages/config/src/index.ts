import { z } from "zod";

const commonEnv = {
  APP_URL: z.url(),
  DATABASE_URL: z.url(),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
};

const senderAddress = z.string().trim().refine(
  (value) => {
    const bracketedAddress = value.match(/<([^<>]+)>$/)?.[1];
    return z.email().safeParse((bracketedAddress ?? value).trim()).success;
  },
  { message: "EMAIL_FROM must contain a valid sender email address." },
);

const authEnvSchema = z.object({
  ...commonEnv,
  PREVIEW_AUTH_ORIGIN: z.url().refine((value) => {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password &&
      url.pathname === "/" && !url.search && !url.hash;
  }, "PREVIEW_AUTH_ORIGIN must be an HTTPS origin without credentials, path, query, or fragment.")
    .transform((value) => new URL(value).origin).optional(),
  BETTER_AUTH_SECRET: z.string().min(32),
  EMAIL_FROM: senderAddress,
  RESEND_API_KEY: z.string().min(1),
  TWILIO_ACCOUNT_SID: z.string().regex(/^AC[a-fA-F0-9]{32}$/),
  TWILIO_AUTH_TOKEN: z.string().min(1),
  TWILIO_VERIFY_SERVICE_SID: z.string().regex(/^VA[a-fA-F0-9]{32}$/),
});

const rateLimitEnvSchema = z.object({
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1),
  UPSTASH_REDIS_REST_URL: z.url(),
});

const outboxEnvSchema = z.object({
  QSTASH_CURRENT_SIGNING_KEY: z.string().min(1),
  QSTASH_NEXT_SIGNING_KEY: z.string().min(1),
  QSTASH_OUTBOX_URL: z.url().refine((value) => {
    const url = new URL(value);
    return (
      (url.protocol === "https:" ||
        (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) &&
      url.pathname === "/api/internal/outbox" &&
      !url.username && !url.password && !url.search && !url.hash
    );
  }, "QSTASH_OUTBOX_URL must be the exact HTTPS outbox endpoint (HTTP is allowed on localhost)."),
});

const serverEnvSchema = z.object({
  ...commonEnv,
  BETTER_AUTH_SECRET: z.string().min(32),
  EMAIL_FROM: senderAddress,
  RESEND_API_KEY: z.string().min(1),
  TWILIO_ACCOUNT_SID: z.string().regex(/^AC[a-fA-F0-9]{32}$/),
  TWILIO_AUTH_TOKEN: z.string().min(1),
  TWILIO_VERIFY_SERVICE_SID: z.string().regex(/^VA[a-fA-F0-9]{32}$/),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1),
  UPSTASH_REDIS_REST_URL: z.url(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;
export type AuthEnv = z.infer<typeof authEnvSchema>;
export type RateLimitEnv = z.infer<typeof rateLimitEnvSchema>;

export function parseServerEnv(source: NodeJS.ProcessEnv): ServerEnv {
  return serverEnvSchema.parse(source);
}

export function getAuthEnv(): AuthEnv {
  return authEnvSchema.parse(process.env);
}

export function getRateLimitEnv(): RateLimitEnv {
  return rateLimitEnvSchema.parse(process.env);
}

export function getOutboxEnv() {
  return outboxEnvSchema.parse(process.env);
}

export function getServerEnv(): ServerEnv {
  return parseServerEnv(process.env);
}
