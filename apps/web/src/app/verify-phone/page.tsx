import Link from "next/link";
import { PhoneVerificationForm } from "../../components/phone-verification-form";

export default function VerifyPhonePage() {
  return (
    <main className="auth-page">
      <Link aria-label="Nabjam home" className="wordmark auth-wordmark" href="/">
        nabjam<span aria-hidden="true">✳</span>
      </Link>
      <PhoneVerificationForm />
    </main>
  );
}
