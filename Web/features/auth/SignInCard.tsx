"use client";

import { useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { Icon } from "@/components/Icon";
import { EMAIL_CODE_LENGTH, isValidEmailCode, normalizeEmailCodeInput } from "@/lib/emailCode";
import { useAuth } from "./AuthProvider";

type SignInMode = "signIn" | "createAccount";
type SignInStep = "username" | "methods" | "email" | "password" | "code";

export function SignInCard() {
  const {
    requestEmailCode,
    verifyEmailCode,
    signIn,
    signInWithPassword,
    cancelPasswordSignIn,
    signInWithPasskey,
    isLoading: authLoading,
    error,
  } = useAuth();
  const [mode, setMode] = useState<SignInMode>("signIn");
  const [step, setStep] = useState<SignInStep>("username");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordCode, setPasswordCode] = useState("");
  const [code, setCode] = useState("");
  const [showOtherMethods, setShowOtherMethods] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isLoading = authLoading || isSubmitting;
  const firstActionRef = useRef<HTMLButtonElement | HTMLInputElement>(null);
  const normalizedUsername = normalizeUsername(username);
  useEffect(() => () => cancelPasswordSignIn(), [cancelPasswordSignIn]);

  useEffect(() => {
    if (step !== "username") firstActionRef.current?.focus();
  }, [step]);

  function resetToUsername() {
    cancelPasswordSignIn();
    setStep("username");
    setEmail("");
    setPassword("");
    setPasswordCode("");
    setCode("");
    setShowOtherMethods(false);
  }

  function handleModeChange(nextMode: SignInMode) {
    setMode(nextMode);
    resetToUsername();
  }

  function handleUsernameSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (normalizedUsername && !isLoading) setStep("methods");
  }

  async function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!normalizedUsername || isLoading) return;
    setIsSubmitting(true);
    try {
      if (step === "email") {
        const didSend = await requestEmailCode(mode, normalizedUsername, email);
        if (didSend) setStep("code");
      } else if (step === "password") {
        await signInWithPassword(normalizedUsername, password, passwordCode);
      }
    } finally {
      setPassword("");
      setPasswordCode("");
      setIsSubmitting(false);
    }
  }

  async function handleCodeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!normalizedUsername || isLoading) return;
    setIsSubmitting(true);
    try {
      await verifyEmailCode(mode, normalizedUsername, email, code);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="sign-in-card" aria-labelledby="sign-in-title">
      <p className="eyebrow">toDō account</p>
      <h1 id="sign-in-title">Keep what matters in step.</h1>

      <div className="sign-in-mode" role="group" aria-label="Account action">
        <button
          className={mode === "signIn" ? "mode-button mode-button-selected" : "mode-button"}
          type="button"
          onClick={() => handleModeChange("signIn")}
          disabled={isLoading}
        >
          Sign in
        </button>
        <button
          className={mode === "createAccount" ? "mode-button mode-button-selected" : "mode-button"}
          type="button"
          onClick={() => handleModeChange("createAccount")}
          disabled={isLoading}
        >
          Create account
        </button>
      </div>

      {step === "username" ? (
        <form className="sign-in-username-form" onSubmit={handleUsernameSubmit}>
          <div className="sign-in-username-control">
            <label className="field-label" htmlFor="sign-in-username">Username</label>
            <input
              id="sign-in-username"
              className="text-input"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="yourname"
              aria-invalid={Boolean(username && !normalizedUsername)}
              disabled={isLoading}
            />
          </div>
          <button
            className="sign-in-forward-button"
            type="submit"
            aria-label="Move forward to sign-in options"
            title="Move forward"
            disabled={isLoading || !normalizedUsername}
          >
            <Icon name="arrow-right" size={21} />
          </button>
        </form>
      ) : null}

      {step === "methods" ? (
        <div className="sign-in-provider-step" role="group" aria-label="Sign-in options">
          <div className="sign-in-actions">
            {mode === "signIn" ? (
              <button
                ref={firstActionRef as RefObject<HTMLButtonElement>}
                className="provider-button provider-button-passkey"
                type="button"
                onClick={() => void signInWithPasskey(normalizedUsername ?? "")}
                disabled={isLoading}
              >
                <Icon name="key" size={19} />
                <span>Use passkey</span>
              </button>
            ) : null}
            <button
              ref={mode === "createAccount" ? firstActionRef as RefObject<HTMLButtonElement> : undefined}
              className="provider-button provider-button-email"
              type="button"
              onClick={() => setStep(mode === "signIn" ? "password" : "email")}
              disabled={isLoading}
            >
              <Icon name={mode === "signIn" ? "lock" : "mail"} size={19} />
              <span>{mode === "signIn" ? "Use password" : "Use email"}</span>
            </button>
            <button
              className="text-action"
              type="button"
              onClick={() => setShowOtherMethods((current) => !current)}
              aria-expanded={showOtherMethods}
              disabled={isLoading}
            >
              <span>Other sign-in methods</span>
              <Icon name={showOtherMethods ? "chevron-up" : "chevron-down"} size={16} />
            </button>
            {showOtherMethods ? (
              <>
                <button
                  className="provider-button provider-button-apple"
                  type="button"
                  onClick={() => void signIn("apple", mode, normalizedUsername ?? "")}
                  disabled={isLoading}
                >
                  <span className="provider-symbol" aria-hidden="true"><Icon name="apple" size={20} /></span>
                  <span>Continue with Apple</span>
                </button>
                <button
                  className="provider-button provider-button-google"
                  type="button"
                  onClick={() => void signIn("google", mode, normalizedUsername ?? "")}
                  disabled={isLoading}
                >
                  <span className="provider-symbol" aria-hidden="true"><Icon name="google" size={20} /></span>
                  <span>Continue with Google</span>
                </button>
              </>
            ) : null}
            <button className="text-action" type="button" onClick={resetToUsername} disabled={isLoading}>
              <Icon name="arrow-left" size={16} />
              <span>Change username</span>
            </button>
          </div>
        </div>
      ) : null}

      {step === "email" || step === "password" ? (
        <form className="sign-in-provider-step sign-in-email-form" onSubmit={(event) => void handleEmailSubmit(event)}>
          {step === "email" ? <>
          <label className="field-label" htmlFor="sign-in-email">Email</label>
          <input
            ref={firstActionRef as RefObject<HTMLInputElement>}
            id="sign-in-email"
            className="text-input"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            inputMode="email"
            placeholder="you@example.com"
            disabled={isLoading}
            required
          />
          </> : <input className="sr-only" tabIndex={-1} aria-hidden="true" name="username" autoComplete="username" readOnly value={username} />}
          {step === "password" ? (
            <>
              <label className="field-label" htmlFor="sign-in-password">Password</label>
              <input
                ref={firstActionRef as RefObject<HTMLInputElement>}
                id="sign-in-password"
                className="text-input"
                type="password"
                name="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                disabled={isLoading}
                required
              />
              <label className="field-label" htmlFor="password-totp-code">Authenticator code</label>
              <input id="password-totp-code" className="text-input sign-in-code-input"
                value={passwordCode} onChange={(event) => setPasswordCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}"
                disabled={isLoading} required />
            </>
          ) : null}
          <div className="sign-in-form-actions">
            <button className="primary-button" type="submit" disabled={isLoading || (step === "password" && (!password || passwordCode.length !== 6))}>
              <span>{isLoading ? "Working…" : step === "password" ? "Sign in" : "Send code"}</span>
              <Icon name="arrow-right" size={17} />
            </button>
            <button className="text-action" type="button" onClick={() => {
              cancelPasswordSignIn(); setPassword(""); setPasswordCode(""); setCode(""); setStep("methods");
            }} disabled={authLoading}>
              <Icon name="arrow-left" size={16} />
              <span>Other options</span>
            </button>
          </div>
        </form>
      ) : null}

      {step === "code" ? (
        <form className="sign-in-provider-step sign-in-email-form" onSubmit={(event) => void handleCodeSubmit(event)}>
          <label className="field-label" htmlFor="sign-in-code">Email code</label>
          <input
            ref={firstActionRef as RefObject<HTMLInputElement>}
            id="sign-in-code"
            className="text-input sign-in-code-input"
            value={code}
            onChange={(event) => setCode(normalizeEmailCodeInput(event.target.value))}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder={"0".repeat(EMAIL_CODE_LENGTH)}
            maxLength={EMAIL_CODE_LENGTH}
            disabled={isLoading}
            required
          />
          <div className="sign-in-form-actions">
            <button className="primary-button" type="submit" disabled={isLoading || !isValidEmailCode(code)}>
              <span>{isLoading ? "Checking…" : "Verify email"}</span>
              <Icon name="check" size={17} />
            </button>
            <button className="text-action" type="button" onClick={() => { setCode(""); setStep("email"); }} disabled={isLoading}>
              Use a different email
            </button>
          </div>
        </form>
      ) : null}

      {error && !error.includes("VITE_SUPABASE") ? (
        <p className="inline-error" role="alert">{error}</p>
      ) : null}
    </section>
  );
}

function normalizeUsername(value: string): string | null {
  const normalized = value.trim().replace(/^@/, "").toLowerCase();
  if (!/^[a-z0-9._]{3,30}$/.test(normalized)) return null;
  if (normalized.startsWith(".") || normalized.endsWith(".")) return null;
  return normalized;
}
