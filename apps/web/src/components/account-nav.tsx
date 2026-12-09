"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@knabjam/ui";
import { authClient } from "../lib/auth-client";

export function AccountNav() {
  const { data: session, error, isPending, refetch } = authClient.useSession();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);

  async function signOut() {
    setSigningOut(true);
    setSignOutError(false);
    try {
      const result = await authClient.signOut();
      if (result.error) {
        setSignOutError(true);
      }
    } catch {
      setSignOutError(true);
    } finally {
      setSigningOut(false);
    }
  }

  if (isPending) {
    return <span aria-live="polite" className="account-status">Checking sign-in...</span>;
  }

  if (error) {
    return (
      <div className="account-nav">
        <span className="account-error" role="alert">Could not check sign-in.</span>
        <Button onClick={() => void refetch()} type="button" variant="quiet">Retry</Button>
      </div>
    );
  }

  if (!session) {
    return (
      <Button asChild aria-label="Sign in to Knabjam" variant="quiet">
        <Link href="/sign-in">Sign in</Link>
      </Button>
    );
  }

  return (
    <div className="account-nav">
      {signOutError && <span className="account-error" role="alert">Could not sign out. Try again.</span>}
      {!session.user.phoneNumberVerified && (
        <Link className="text-link" href="/verify-phone">Verify phone</Link>
      )}
      <span className="account-status">Signed in</span>
      <Button disabled={signingOut} onClick={() => void signOut()} type="button" variant="quiet">
        {signingOut ? "Signing out..." : "Sign out"}
      </Button>
    </div>
  );
}
