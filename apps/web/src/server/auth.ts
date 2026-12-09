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

export function createAuth() {
  const env = getAuthEnv();
  const appUrl =
    process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : env.APP_URL;
  const resend = new Resend(env.RESEND_API_KEY);
  const db = getDb();

  return betterAuth({
    appName: "Knabjam",
    baseURL: appUrl,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [appUrl],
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
              ? "Your Knabjam sign-in code"
              : type === "email-verification"
                ? "Verify your Knabjam email"
                : "Reset your Knabjam password";
          const { error } = await resend.emails.send({
            from: env.EMAIL_FROM,
            to: [email],
            subject,
            text: `Your Knabjam verification code is ${otp}. It expires shortly.`,
            html: `<p>Your Knabjam verification code is <strong>${otp}</strong>.</p><p>It expires shortly.</p>`,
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
