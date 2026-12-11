import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { getAuthEnv } from "@knabjam/config";
import {
  getDb,
  account,
  rateLimit,
  session,
  user,
  verification,
} from "@knabjam/db";
import { Resend } from "resend";
import { betterAuth } from "better-auth";
import { emailOTP, phoneNumber } from "better-auth/plugins";
import { sendPhoneVerification, verifyPhoneCode } from "./twilio-verify";

const safeAuthLogMessages = new Set([
  "INTERNAL_SERVER_ERROR",
  "Failed to read session from database",
  "Failed to delete session from database",
  "Error pruning rate limit rows",
]);

export function createAuth() {
  const env = getAuthEnv();
  const development = process.env.NODE_ENV === "development";
  const preview = !development && process.env.VERCEL_ENV === "preview";
  function previewOrigin(host: string) {
    if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.vercel\.app$/i.test(host)) {
      throw new Error("Invalid Vercel Preview hostname.");
    }
    return `https://${host}`;
  }
  const deploymentHost = process.env.VERCEL_URL;
  if (preview && !deploymentHost) {
    throw new Error("VERCEL_URL is required for Preview authentication.");
  }
  const appUrl = preview && deploymentHost ? previewOrigin(deploymentHost) : env.APP_URL;
  const branchHost = process.env.VERCEL_BRANCH_URL;
  const trustedOrigins = [appUrl];
  if (development && !trustedOrigins.includes("http://localhost:3000")) {
    trustedOrigins.push("http://localhost:3000");
  }
  if (preview && branchHost) {
    trustedOrigins.push(previewOrigin(branchHost));
  }
  const customPreviewOrigin = preview ? env.PREVIEW_AUTH_ORIGIN : undefined;
  if (customPreviewOrigin) trustedOrigins.push(customPreviewOrigin);
  const baseURL = customPreviewOrigin
    ? {
        allowedHosts: trustedOrigins.map((origin) => new URL(origin).host),
        protocol: "https" as const,
      }
    : appUrl;
  const resend = new Resend(env.RESEND_API_KEY);
  const db = getDb();

  return betterAuth({
    appName: "Nabjam",
    baseURL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins,
    logger: {
      log(level, message) {
        const category = safeAuthLogMessages.has(message) ? message : "Authentication library event";
        if (level === "error") console.error(category);
        else if (level === "warn") console.warn(category);
        else console.info(category);
      },
    },
    rateLimit: {
      enabled: true,
      window: 10,
      max: 100,
      storage: "database",
      modelName: "rateLimit",
      customRules: {
        "/email-otp/send-verification-otp": {
          window: 60,
          max: 5,
        },
        "/phone-number/send-otp": {
          window: 60,
          max: 3,
        },
      },
    },
    advanced: {
      ipAddress: {
        ipAddressHeaders: ["x-forwarded-for"],
      },
    },
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user, session, account, verification, rateLimit },
    }),
    emailAndPassword: {
      enabled: false,
    },
    plugins: [
      emailOTP({
        async sendVerificationOTP({ email, otp, type }) {
          const subject =
            type === "sign-in"
              ? "Your Nabjam sign-in code"
              : type === "email-verification"
                ? "Verify your Nabjam email"
                : "Reset your Nabjam password";
          const { error } = await resend.emails.send({
            from: env.EMAIL_FROM,
            to: [email],
            subject,
            text: `Your Nabjam verification code is ${otp}. It expires shortly.`,
            html: `<p>Your Nabjam verification code is <strong>${otp}</strong>.</p><p>It expires shortly.</p>`,
          });
          if (error) {
            throw new Error("Resend could not deliver the authentication email.");
          }
        },
      }),
      phoneNumber({
        sendOTP: ({ phoneNumber: number }) => sendPhoneVerification(number),
        verifyOTP: ({ phoneNumber: number, code }) =>
          verifyPhoneCode(number, code),
        requireVerification: true,
      }),
    ],
  });
}
