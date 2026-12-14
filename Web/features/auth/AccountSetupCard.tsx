"use client";

import { useId, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { useAuth, type AccountResolutionState } from "./AuthProvider";

const stateCopy: Record<AccountResolutionState, string> = {
  signedOut: "Sign in to continue.",
  resolving: "Checking the account behind this sign-in…",
  needsUsername: "Choose the public username that identifies this toDō account.",
  migrationRequired: "Confirm your username once to finish moving this account to the current account system.",
  mfaRequired: "Enter the code from your authenticator app before your toDōs open.",
  recoveryRequired: "Recover in the native app.",
  reauthenticationRequired: "Sign in again.",
  securityUnavailable: "Account security unavailable.",
  accountMismatch: "This provider is connected to a different toDō username. Nothing was linked or moved.",
  resolved: "Your account is ready.",
};

export function AccountSetupCard() {
  const {
    profileUsername,
    resolutionState,
    error,
    isLoading,
    completeAccountSetup,
    signOut,
    user,
    retryAccountResolution,
  } = useAuth();
  const [enteredUsername, setEnteredUsername] = useState("");
  const username = profileUsername ?? enteredUsername;

  const normalized = normalizeUsername(username);
  const isMismatch = resolutionState === "accountMismatch";
  const isMFARequired = resolutionState === "mfaRequired";
  const isRecoveryRestricted = resolutionState === "recoveryRequired";
  const securityStopped = ["recoveryRequired", "reauthenticationRequired", "securityUnavailable"].includes(resolutionState);

  return (
    <section className="sign-in-card" aria-labelledby="account-setup-title">
      <p className="eyebrow">Account setup</p>
      <h1 id="account-setup-title">{isMFARequired ? "Verify your account." : isRecoveryRestricted ? "recover in the app" : resolutionState === "reauthenticationRequired" ? "Sign in again." : resolutionState === "securityUnavailable" ? "Account security unavailable." : "Finish your toDō account."}</h1>
      {!isMFARequired && !securityStopped ? <p className="sign-in-copy">{stateCopy[resolutionState]}</p> : null}

      {securityStopped ? (
        <div className="sign-in-actions">
          {isRecoveryRestricted ? <NativeRecoveryInstructions /> : null}
          {resolutionState !== "reauthenticationRequired" ? <button className="primary-button" type="button" disabled={isLoading} onClick={() => void retryAccountResolution()}>Check again</button> : null}
          <button className="text-action" type="button" onClick={() => void signOut()} disabled={isLoading}>Sign out</button>
        </div>
      ) : isMFARequired ? (
        <AuthenticatorChallenge key={user?.id ?? "unavailable"} />
      ) : isMismatch ? (
        <button
          className="secondary-button"
          type="button"
          onClick={() => void signOut()}
          disabled={isLoading}
        >
          Sign out and try again
        </button>
      ) : (
        <>
          <label className="field-label" htmlFor="account-username">
            Username
          </label>
          <input
            id="account-username"
            className="text-input"
            value={username}
            onChange={(event) => setEnteredUsername(event.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="yourname"
            disabled={isLoading || resolutionState === "resolving"}
          />
          <button
            className="primary-button"
            type="button"
            onClick={() => void completeAccountSetup(username)}
            disabled={!normalized || isLoading || !user}
          >
            Continue
          </button>
        </>
      )}

      {error && !error.includes("VITE_SUPABASE") ? (
        <p className="inline-error" role="alert">{error}</p>
      ) : null}
    </section>
  );
}

function AuthenticatorChallenge() {
  const { mfaFactors, verifyMFA, signOut, isLoading } = useAuth();
  const [mfaCode, setMfaCode] = useState("");
  const [showRecovery, setShowRecovery] = useState(false);
  const recoveryID = useId();
  const recoveryTitleRef = useRef<HTMLHeadingElement>(null);
  const mfaFactor = mfaFactors[0] ?? null;

  useEffect(() => {
    if (showRecovery) recoveryTitleRef.current?.focus();
  }, [showRecovery]);

  return (
    <div className="sign-in-actions">
      {showRecovery ? (
        <section className="auth-recovery" id={recoveryID} aria-labelledby={`${recoveryID}-title`}>
          <h2 id={`${recoveryID}-title`} ref={recoveryTitleRef} tabIndex={-1}>recover in the app</h2>
          <NativeRecoveryInstructions />
        </section>
      ) : (
        <form className="sign-in-actions" onSubmit={(event) => {
          event.preventDefault();
          if (mfaFactor && !isLoading && mfaCode.length === 6) void verifyMFA(mfaFactor.id, mfaCode);
        }}>
          <p className="sign-in-copy">{stateCopy.mfaRequired}</p>
          <label className="field-label" htmlFor="account-mfa-code">Authenticator code</label>
          <input
            id="account-mfa-code"
            className="text-input sign-in-code-input"
            value={mfaCode}
            onChange={(event) => setMfaCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="000000"
            maxLength={6}
            disabled={isLoading || !mfaFactor}
          />
          <button className="primary-button" type="submit" disabled={isLoading || !mfaFactor || mfaCode.length !== 6}>
            <Icon name="check" size={18} /> Verify
          </button>
          {!mfaFactor ? <p className="inline-error">Reload this page or sign out and try again.</p> : null}
        </form>
      )}
      <button
        className="text-action auth-recovery-toggle"
        type="button"
        aria-expanded={showRecovery}
        aria-controls={showRecovery ? recoveryID : undefined}
        disabled={isLoading}
        onClick={() => { setMfaCode(""); setShowRecovery((current) => !current); }}
      >
        {showRecovery ? "Back to authenticator" : "Lost access to your authenticator?"}
      </button>
      <button className="text-action" type="button" onClick={() => void signOut()} disabled={isLoading}>Sign out</button>
    </div>
  );
}

function NativeRecoveryInstructions() {
  const { user } = useAuth();
  const hasVerifiedEmail = Boolean(user?.email?.trim() && user.email_confirmed_at);
  return <div className="auth-recovery">
    <p>Open the installed toDō app on iOS, iPadOS, Android, or Mac and start sign-in there.</p>
    {hasVerifiedEmail ? <p>Use its lost-authenticator recovery flow. Enter the short-lived code sent to your already-verified email in that app, then enroll and verify a replacement authenticator.</p>
      : <p>This account has no verified recovery email. Contact <a href="mailto:security@iamshift.dev">security@iamshift.dev</a> for recovery support.</p>}
    <p>Web stays locked. After recovery, return here and verify with your replacement authenticator. An email code does not replace MFA.</p>
    <p>Never send support your password, email code, authenticator code, or authenticator setup key.</p>
  </div>;
}

function normalizeUsername(value: string): string | null {
  const normalized = value.trim().replace(/^@/, "").toLowerCase();
  if (!/^[a-z0-9._]{3,30}$/.test(normalized)) return null;
  if (normalized.startsWith(".") || normalized.endsWith(".")) return null;
  return normalized;
}
