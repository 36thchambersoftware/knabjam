import Link from "next/link";
import { SignInForm } from "../../components/sign-in-form";

export default function SignInPage() {
  return (
    <main className="auth-page">
      <Link aria-label="Nabjam home" className="wordmark auth-wordmark" href="/">
        nabjam<span aria-hidden="true">✳</span>
      </Link>
      <SignInForm />
    </main>
  );
}
