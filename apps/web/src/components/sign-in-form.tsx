"use client";

import { z } from "zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "../lib/auth-client";

const emailSchema = z.email();
const codeSchema = z.string().regex(/^\d{6}$/);

export function SignInForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function sendCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const parsedEmail = emailSchema.safeParse(email.trim());
    if (!parsedEmail.success) {
      setError("Enter a valid email address.");
      return;
    }

    setBusy(true);
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({
        email: parsedEmail.data,
        type: "sign-in",
      });
      if (result.error) {
        setError(result.error.message ?? "We could not send your sign-in code.");
        return;
      }
      setCodeSent(true);
    } catch (sendError) {
      setError(
        sendError instanceof Error
          ? sendError.message
          : "We could not send your sign-in code.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function completeSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const parsedCode = codeSchema.safeParse(code);
    if (!parsedCode.success) {
      setError("Enter the six-digit code from your email.");
      return;
    }

    setBusy(true);
    try {
      const result = await authClient.signIn.emailOtp({
        email: email.trim(),
        otp: parsedCode.data,
      });
      if (result.error) {
        setError(result.error.message ?? "That code could not be verified.");
        return;
      }
      router.replace("/verify-phone");
      router.refresh();
    } catch (signInError) {
      setError(
        signInError instanceof Error
          ? signInError.message
          : "That code could not be verified.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="sign-in-title" className="auth-card">
      <p className="eyebrow">Welcome back</p>
      <h1 id="sign-in-title">Your binder is<br /><em>waiting.</em></h1>
      <p className="auth-description">
        We’ll email you a one-time code. No password to remember.
      </p>
      {!codeSent ? (
        <form className="auth-form" onSubmit={sendCode}>
          <label htmlFor="email">Email address</label>
          <input
            autoComplete="email"
            autoFocus
            id="email"
            name="email"
            onChange={(event) => setEmail(event.currentTarget.value)}
            required
            type="email"
            value={email}
          />
          <button disabled={busy} type="submit">
            {busy ? "Sending…" : "Email me a code"}
          </button>
        </form>
      ) : (
        <form className="auth-form" onSubmit={completeSignIn}>
          <p className="sent-note">A code is on its way to <strong>{email}</strong>.</p>
          <label htmlFor="code">Six-digit code</label>
          <input
            autoComplete="one-time-code"
            autoFocus
            id="code"
            inputMode="numeric"
            maxLength={6}
            name="code"
            onChange={(event) => setCode(event.currentTarget.value)}
            required
            type="text"
            value={code}
          />
          <button disabled={busy} type="submit">
            {busy ? "Checking…" : "Continue"}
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
            Use a different email
          </button>
        </form>
      )}
      <p aria-live="polite" className="auth-error">{error}</p>
      <Link className="auth-back" href="/">Back to discovering</Link>
    </section>
  );
}
