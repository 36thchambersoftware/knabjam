import { z } from "zod";
import { getAuthEnv } from "@knabjam/config";

const verificationSchema = z.object({
  status: z.string(),
});

const twilioErrorSchema = z.object({
  code: z.number().int().nonnegative(),
});

function getTwilioCredentials() {
  const {
    TWILIO_ACCOUNT_SID: accountSid,
    TWILIO_AUTH_TOKEN: authToken,
    TWILIO_VERIFY_SERVICE_SID: serviceSid,
  } = getAuthEnv();
  return { accountSid, authToken, serviceSid };
}

async function postTwilioForm(
  path: string,
  values: Record<string, string>,
): Promise<Response> {
  const { accountSid, authToken, serviceSid } = getTwilioCredentials();
  const credentials = Buffer.from(`${accountSid}:${authToken}`).toString("base64");
  return fetch(`https://verify.twilio.com/v2/Services/${serviceSid}/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(values),
    signal: AbortSignal.timeout(10_000),
  });
}

export async function sendPhoneVerification(phoneNumber: string): Promise<void> {
  const response = await postTwilioForm("Verifications", {
    To: phoneNumber,
    Channel: "sms",
  });
  if (!response.ok) {
    let responseBody: unknown;
    try {
      responseBody = await response.json();
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      console.error("Twilio Verify returned an invalid error response", {
        status: response.status,
      });
    }
    const twilioError = twilioErrorSchema.safeParse(responseBody);
    console.error("Twilio Verify could not start a verification", {
      status: response.status,
      ...(twilioError.success ? { code: twilioError.data.code } : {}),
    });
    throw new Error(`Twilio Verify could not start a verification (${response.status}).`);
  }
  const result = verificationSchema.parse(await response.json());
  if (result.status !== "pending") {
    throw new Error("Twilio Verify returned an unexpected verification state.");
  }
}

export async function verifyPhoneCode(
  phoneNumber: string,
  code: string,
): Promise<boolean> {
  const response = await postTwilioForm("VerificationCheck", {
    To: phoneNumber,
    Code: code,
  });
  if (!response.ok) {
    throw new Error(`Twilio Verify could not check the code (${response.status}).`);
  }
  const result = verificationSchema.parse(await response.json());
  return result.status === "approved";
}
