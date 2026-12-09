"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { authClient } from "../lib/auth-client";

const phoneSchema = z.string().regex(/^\+[1-9]\d{1,14}$/, {
  message: "Use international format, for example +14155550123.",
});
const codeSchema = z.string().regex(/^\d{6}$/);

export function PhoneVerificationForm() {
  const router = useRouter();
  const { data: session, error: sessionError, isPending: sessionPending, refetch } = authClient.useSession();
  const [phoneNumber, setPhoneNumber] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function sendCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const parsedPhone = phoneSchema.safeParse(phoneNumber);
    if (!parsedPhone.success) {
      setError(parsedPhone.error.issues[0]?.message ?? "Enter a valid phone number.");
      return;
    }

    setBusy(true);
    try {
      const result = await authClient.phoneNumber.sendOtp({
        phoneNumber: parsedPhone.data,
      });
      if (result.error) {
        setError(result.error.message ?? "We could not send your verification code.");
        return;
      }
      setCodeSent(true);
    } catch (sendError) {
      setError(
        sendError instanceof Error
          ? sendError.message
          : "We could not send your verification code.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const parsedCode = codeSchema.safeParse(code);
    if (!parsedCode.success) {
      setError("Enter the six-digit code from your text message.");
      return;
    }

    setBusy(true);
    try {
      const result = await authClient.phoneNumber.verify({
        phoneNumber,
        code: parsedCode.data,
        updatePhoneNumber: true,
      });
      if (result.error) {
        setError(result.error.message ?? "That code could not be verified.");
        return;
      }
      router.replace("/");
      router.refresh();
    } catch (verifyError) {
      setError(
        verifyError instanceof Error
          ? verifyError.message
          : "That code could not be verified.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (sessionPending) {
    return <p className="auth-card">Checking your sign-in…</p>;
  }
  if (sessionError) {
    return (
      <section className="auth-card">
        <p role="alert">Could not check sign-in.</p>
        <button className="auth-action-link" onClick={() => void refetch()} type="button">Retry</button>
      </section>
    );
  }
  if (!session) {
    return (
      <section className="auth-card">
        <p className="eyebrow">One more step</p>
        <h1>Sign in to<br /><em>continue.</em></h1>
        <Link className="auth-action-link" href="/sign-in">Go to sign in</Link>
      </section>
    );
  }

  if (session.user.phoneNumberVerified) {
    return (
      <section className="auth-card">
        <p className="eyebrow">Ready to collect</p>
        <h1>Your phone is<br /><em>already verified.</em></h1>
        <Link className="auth-action-link" href="/">Continue to Knabjam</Link>
      </section>
    );
  }

  return (
    <section aria-labelledby="phone-title" className="auth-card">
      <p className="eyebrow">Keep collecting safely</p>
      <h1 id="phone-title">Verify your<br /><em>phone.</em></h1>
      <p className="auth-description">
        A verified phone is required before claiming free packs.
      </p>
      {!codeSent ? (
        <form className="auth-form" onSubmit={sendCode}>
          <label htmlFor="phone-number">Phone number</label>
          <input
            autoComplete="tel"
            autoFocus
            id="phone-number"
            inputMode="tel"
            onChange={(event) => setPhoneNumber(event.currentTarget.value)}
            placeholder="+14155550123"
            required
            type="tel"
            value={phoneNumber}
          />
          <button disabled={busy} type="submit">
            {busy ? "Sending…" : "Text me a code"}
          </button>
        </form>
      ) : (
        <form className="auth-form" onSubmit={verifyCode}>
          <p className="sent-note">A code was sent to <strong>{phoneNumber}</strong>.</p>
          <label htmlFor="phone-code">Six-digit code</label>
          <input
            autoComplete="one-time-code"
            autoFocus
            id="phone-code"
            inputMode="numeric"
            maxLength={6}
            onChange={(event) => setCode(event.currentTarget.value)}
            required
            type="text"
            value={code}
          />
          <button disabled={busy} type="submit">
            {busy ? "Checking…" : "Verify phone"}
          </button>
          <button
            className="auth-secondary"
            disabled={busy}
            onClick={() => {
              setCodeSent(false);
              setCode("");
              setError("");
            }}
            type="button"
          >
            Change phone number
          </button>
        </form>
      )}
      <p aria-live="polite" className="auth-error">{error}</p>
      <Link className="auth-back" href="/">Back to discovering</Link>
    </section>
  );
}
