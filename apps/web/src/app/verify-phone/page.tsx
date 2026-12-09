import Link from "next/link";
import { PhoneVerificationForm } from "../../components/phone-verification-form";

export default function VerifyPhonePage() {
  return (
    <main className="auth-page">
      <Link aria-label="Knabjam home" className="wordmark auth-wordmark" href="/">
        knabjam<span aria-hidden="true">✳</span>
      </Link>
      <PhoneVerificationForm />
    </main>
  );
}
