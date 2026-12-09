import { importJWK, SignJWT } from "jose";
import { z } from "zod";

const signingKeySchema = z.object({
  kty: z.literal("EC"),
  crv: z.literal("P-256"),
  kid: z.string().min(1),
  x: z.string().min(1),
  y: z.string().min(1),
  d: z.string().min(1),
});

export async function issueRealtimeToken(subject: string, sessionExpiresAt: Date) {
  const uuid = z.uuid().parse(subject);
  const key = signingKeySchema.parse(JSON.parse(z.string().min(1).parse(
    process.env.SUPABASE_REALTIME_SIGNING_JWK,
  )));
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = Math.min(now + 300, Math.floor(sessionExpiresAt.getTime() / 1000));
  if (!Number.isFinite(expiresAt) || expiresAt <= now) {
    throw new Error("Cannot issue a Realtime token for an expired session.");
  }

  const privateKey = await importJWK(key, "ES256");
  const token = await new SignJWT({ role: "authenticated" })
    .setProtectedHeader({ alg: "ES256", typ: "JWT", kid: key.kid })
    .setSubject(uuid)
    .setAudience("authenticated")
    .setIssuedAt(now)
    .setExpirationTime(expiresAt)
    .sign(privateKey);

  return { token, expiresAt };
}
