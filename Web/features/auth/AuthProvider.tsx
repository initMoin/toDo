"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { User } from "@supabase/supabase-js";
import { EMAIL_CODE_LENGTH, isValidEmailCode } from "@/lib/emailCode";
import {
  accountAdmission,
  supabase,
  supabaseConfigurationIssue,
  supabaseConfiguration,
  passwordSessionValidation,
  type WebProvider,
  type WebSession,
} from "@/lib/supabase";
import {
  isRecentVerification,
  latestSecondFactorTimestamp,
} from "@/lib/authAssurance";
import { loadEntitlements } from "@/features/todos/data";
import { resolveWebEntitlementState } from "@/lib/webEntitlements";
import { requestPasswordSession } from "@/lib/passwordSignIn";
import {
  createPrivateProfileImageCache,
  PROFILE_FIELDS,
  savePrivateProfileImage,
  validateProfileImagePath,
  type PrivateProfileImageCache,
  type ProfileImageScope,
  type ProfileRecord,
} from "@/lib/profileImages";

type AuthContextValue = {
  user: User | null;
  session: WebSession | null;
  profileUsername: string | null;
  profileAvatarPath: string | null;
  profileImageCache: PrivateProfileImageCache;
  accountSetupVersion: number | null;
  mfaFactors: WebMFAFactor[];
  mfaAssuranceLevel: "aal1" | "aal2" | null;
  resolutionState: AccountResolutionState;
  isResolved: boolean;
  webAccessState: WebAccessState;
  isLoading: boolean;
  isRestoringSession: boolean;
  isConfigured: boolean;
  error: string | null;
  signIn: (
    provider: WebProvider,
    intent: AccountAuthenticationIntent,
    expectedUsername: string,
  ) => Promise<void>;
  requestEmailCode: (
    intent: "createAccount" | "signIn",
    expectedUsername: string,
    email: string,
  ) => Promise<boolean>;
  verifyEmailCode: (
    intent: "createAccount" | "signIn",
    expectedUsername: string,
    email: string,
    code: string,
  ) => Promise<boolean>;
  signInWithPassword: (
    expectedUsername: string,
    password: string,
    totpCode: string,
  ) => Promise<boolean>;
  cancelPasswordSignIn: () => void;
  signInWithPasskey: (expectedUsername: string) => Promise<boolean>;
  verifyMFA: (factorID: string, code: string) => Promise<boolean>;
  requireAAL2: (action: string, requireEnrollment?: boolean) => Promise<boolean>;
  completeAccountSetup: (username: string) => Promise<boolean>;
  continueWithAuthenticatedAccount: () => Promise<boolean>;
  saveProfileImage: (image: Blob) => Promise<boolean>;
  signOut: () => Promise<void>;
  retryAccountResolution: () => Promise<void>;
};

export type AccountAuthenticationIntent = "createAccount" | "signIn" | "restoreSession";
export type WebAccessState = "unknown" | "checking" | "granted" | "readOnly" | "paused" | "denied" | "error";
export type AccountResolutionState =
  | "signedOut"
  | "resolving"
  | "needsUsername"
  | "migrationRequired"
  | "mfaRequired"
  | "recoveryRequired"
  | "reauthenticationRequired"
  | "securityUnavailable"
  | "accountMismatch"
  | "resolved";

export type WebMFAFactor = {
  id: string;
  friendlyName: string | null;
  status: "verified";
};


type ProfileResolutionRecord = ProfileRecord;
type PasswordInstallation = { token: string; accountID: string; generation: number; cancelled: boolean; accepted: boolean };

const AuthContext = createContext<AuthContextValue | null>(null);
const pendingLinkAccountStorageKey = "todo.pendingLinkAccountID";
const pendingAuthenticationStorageKey = "todo.pendingAuthentication";
const AUTH_REQUEST_TIMEOUT_MS = 8000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<WebSession | null>(null);
  const [profile, setProfile] = useState<ProfileResolutionRecord | null>(null);
  const [profileImageCache] = useState(() => createPrivateProfileImageCache(supabase));
  const [resolutionState, setResolutionState] = useState<AccountResolutionState>("signedOut");
  const [mfaFactors, setMfaFactors] = useState<WebMFAFactor[]>([]);
  const [mfaAssuranceLevel, setMfaAssuranceLevel] = useState<"aal1" | "aal2" | null>(null);
  const [webAccessState, setWebAccessState] = useState<WebAccessState>("unknown");
  const [isLoading, setIsLoading] = useState(Boolean(supabase));
  const [isRestoringSession, setIsRestoringSession] = useState(Boolean(supabase));
  const [error, setError] = useState<string | null>(null);
  const pendingIntent = useRef<AccountAuthenticationIntent>("restoreSession");
  const pendingExpectedUsername = useRef<string | null>(null);
  const pendingLinkAccountID = useRef<string | null>(null);
  const resolutionRequestID = useRef(0);
  const profileImageSaveID = useRef(0);
  const profileImageSavePending = useRef<ProfileImageScope | null>(null);
  const passwordRequest = useRef<AbortController | null>(null);
  const passwordInstallation = useRef<PasswordInstallation | null>(null);
  const cancelPasswordSignIn = useCallback(() => {
    passwordRequest.current?.abort();
    passwordRequest.current = null;
    if (passwordInstallation.current && !passwordInstallation.current.accepted) {
      passwordInstallation.current.cancelled = true;
      pendingIntent.current = "restoreSession";
      pendingExpectedUsername.current = null;
      clearPendingAuthentication();
    }
  }, []);

  useEffect(() => accountAdmission.subscribe((decision) => {
    resolutionRequestID.current += 1;
    profileImageCache.invalidate();
    setProfile(null);
    setMfaFactors([]);
    setMfaAssuranceLevel(null);
    setWebAccessState("unknown");
    setResolutionState(decision === "locked" ? "recoveryRequired" : decision === "reauthenticate" ? "reauthenticationRequired" : "securityUnavailable");
    setError(null);
    setIsLoading(false);
  }), [profileImageCache]);

  const refreshMFAState = useCallback(async (requestID = resolutionRequestID.current) => {
    if (!supabase) {
      return { factors: [] as WebMFAFactor[], currentLevel: null, nextLevel: null, verifiedAt: null };
    }

    const [factorResult, assuranceResult] = await Promise.all([
      withTimeout(
        supabase.auth.mfa.listFactors(),
        "Your authentication factors could not be loaded in time.",
      ),
      withTimeout(
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
        "Your authentication level could not be checked in time.",
      ),
    ]);
    if (factorResult.error) throw factorResult.error;
    if (assuranceResult.error) throw assuranceResult.error;

    const factors = factorResult.data.totp.map((factor) => ({
      id: factor.id,
      friendlyName: factor.friendly_name ?? null,
      status: "verified" as const,
    }));
    const currentLevel = assuranceResult.data.currentLevel === "aal2" ? "aal2" : "aal1";
    const nextLevel = assuranceResult.data.nextLevel === "aal2" ? "aal2" : "aal1";
    const verifiedAt = latestSecondFactorTimestamp(
      assuranceResult.data.currentAuthenticationMethods,
    );
    if (requestID === resolutionRequestID.current) {
      setMfaFactors(factors);
      setMfaAssuranceLevel(currentLevel);
    }
    return { factors, currentLevel, nextLevel, verifiedAt };
  }, []);

  const entitlementRefreshID = useRef(0);
  const refreshWebAccess = useCallback(async (requestID: number, background = false): Promise<WebAccessState> => {
    if (requestID !== resolutionRequestID.current) return "unknown";
    const refreshID = ++entitlementRefreshID.current;
    if (!supabase) {
      setWebAccessState("error");
      return "error";
    }

    if (!background) setWebAccessState("checking");
    try {
      const entitlements = await loadEntitlements();
      if (requestID !== resolutionRequestID.current || refreshID !== entitlementRefreshID.current) return "unknown";
      const entitlementState = resolveWebEntitlementState(entitlements);
      const nextState: WebAccessState = entitlementState;
      setWebAccessState(nextState);
      return nextState;
    } catch {
      if (requestID === resolutionRequestID.current && refreshID === entitlementRefreshID.current) setWebAccessState("error");
      return "error";
    }
  }, []);

  const resolveSession = useCallback(
    async (
      nextSession: WebSession | null,
      intent: AccountAuthenticationIntent = "restoreSession",
      expectedUsername: string | null = null,
    ) => {
      const requestID = ++resolutionRequestID.current;
      accountAdmission.invalidate();
      profileImageCache.setAccount(nextSession?.user.id ?? null);
      if (!nextSession || !supabase) {
        setProfile(null);
        setMfaFactors([]);
        setMfaAssuranceLevel(null);
        setWebAccessState("unknown");
        setResolutionState("signedOut");
        setIsLoading(false);
        return;
      }

      const expectedLinkAccountID = pendingLinkAccountID.current;
      if (expectedLinkAccountID && nextSession.user.id !== expectedLinkAccountID) {
        // A provider-link callback must never replace the account that started
        // the link. Sign out the unexpected session instead of exposing its
        // data or allowing it to enter the resolved sync path.
        pendingLinkAccountID.current = null;
        clearPendingLinkAccount();
        //await supabase.auth.signOut();
        await supabase.auth.signOut({ scope: "local" });
        setSession(null);
        profileImageCache.setAccount(null);
        setProfile(null);
        setResolutionState("accountMismatch");
        setError("That sign-in method belongs to another toDō account. Nothing was linked.");
        setIsLoading(false);
        return;
      }
      if (expectedLinkAccountID) {
        pendingLinkAccountID.current = null;
        clearPendingLinkAccount();
      }

      setResolutionState("resolving");
      setIsLoading(true);
      setProfile(null);
      setWebAccessState("unknown");

      try {
        const admissionScope = accountAdmission.begin(nextSession.user.id, nextSession.access_token);
        const decision = await accountAdmission.check(admissionScope);
        if (requestID !== resolutionRequestID.current || decision !== "clear") return;
        const mfaState = await refreshMFAState(requestID);
        if (requestID !== resolutionRequestID.current) return;
        if (
          mfaState.factors.length > 0 &&
          mfaState.currentLevel !== "aal2"
        ) {
          profileImageCache.invalidate();
          setResolutionState("mfaRequired");
          setError(null);
          setIsLoading(false);
          return;
        }
        accountAdmission.allow(admissionScope);
      } catch (mfaError) {
        if (requestID !== resolutionRequestID.current) return;
        profileImageCache.invalidate();
        setResolutionState("securityUnavailable");
        setError(getErrorMessage(mfaError, "Your account security could not be checked."));
        setIsLoading(false);
        return;
      }

      let profileResult: {
        data: ProfileResolutionRecord | null;
        error: { message: string } | null;
      };
      try {
        profileResult = await withTimeout(
          supabase
            .from("profiles")
            .select(PROFILE_FIELDS)
            .eq("id", nextSession.user.id)
            .maybeSingle<ProfileResolutionRecord>(),
          "Your toDō profile could not be loaded in time.",
        );
      } catch (profileLoadError) {
        if (requestID !== resolutionRequestID.current) return;
        setError(getErrorMessage(profileLoadError, "Your toDō profile could not be loaded."));
        setIsLoading(false);
        return;
      }

      const { data, error: profileError } = profileResult;

      if (requestID !== resolutionRequestID.current) return;

      if (profileError) {
        setWebAccessState("unknown");
        setResolutionState("needsUsername");
        setError(profileError.message);
        setIsLoading(false);
        return;
      }

      let resolvedProfile = data;
      if ((!resolvedProfile || !resolvedProfile.username) && intent === "createAccount" && expectedUsername) {
        try {
          const { error: claimError } = await withTimeout(
            supabase.rpc("claim_account_username", {
              requested_username: expectedUsername,
            }),
            "Your username could not be claimed in time.",
          );
          if (!claimError) {
            const refreshed = await withTimeout(
              supabase
                .from("profiles")
                .select(PROFILE_FIELDS)
                .eq("id", nextSession.user.id)
                .maybeSingle<ProfileResolutionRecord>(),
              "Your toDō profile could not be refreshed in time.",
            );
            if (requestID !== resolutionRequestID.current) return;
            resolvedProfile = refreshed.data;
            if (refreshed.error) setError(refreshed.error.message);
          } else {
            setError(claimError.message);
          }
        } catch (claimError) {
          if (requestID !== resolutionRequestID.current) return;
          setError(getErrorMessage(claimError, "Your username could not be claimed."));
        }
      }

      if (requestID !== resolutionRequestID.current) return;

      if (!resolvedProfile?.username) {
        setWebAccessState("unknown");
        setResolutionState("needsUsername");
        setIsLoading(false);
        return;
      }

      if (resolvedProfile.id.toLowerCase() !== nextSession.user.id.toLowerCase()) {
        setResolutionState("accountMismatch");
        setIsLoading(false);
        return;
      }
      profileImageCache.invalidate(nextSession.user.id);
      setProfile(resolvedProfile);
      if ((resolvedProfile.account_setup_version ?? 1) < 2) {
        setWebAccessState("unknown");
        setResolutionState("migrationRequired");
        setIsLoading(false);
        return;
      }

      const normalizedExpected = normalizeUsername(expectedUsername);
      const normalizedActual = normalizeUsername(resolvedProfile.username);
      if (
        normalizedExpected &&
        normalizedActual &&
        normalizedExpected !== normalizedActual &&
        (intent === "signIn" || intent === "createAccount")
      ) {
        clearPendingAuthentication();
        pendingIntent.current = "restoreSession";
        pendingExpectedUsername.current = null;
        setWebAccessState("unknown");
        setResolutionState("accountMismatch");
        setError("This provider is connected to a different toDō username. Nothing was linked or moved.");
        setIsLoading(false);
        return;
      }

      await refreshWebAccess(requestID);
      if (requestID !== resolutionRequestID.current) return;

      setResolutionState("resolved");
      setError(null);
      clearPendingAuthentication();
      pendingIntent.current = "restoreSession";
      pendingExpectedUsername.current = null;
      setIsLoading(false);
    },
    [profileImageCache, refreshMFAState, refreshWebAccess],
  );

  useEffect(() => {
    if (!supabase) {
      return;
    }

    let isMounted = true;
    const authClient = supabase;
    pendingLinkAccountID.current =
      typeof window === "undefined"
        ? null
        : window.sessionStorage.getItem(pendingLinkAccountStorageKey);
    const pendingAuthentication = readPendingAuthentication();
    pendingIntent.current = pendingAuthentication?.intent ?? "restoreSession";
    pendingExpectedUsername.current = pendingAuthentication?.expectedUsername ?? null;
    const callbackError = readAuthCallbackError();
    if (callbackError) {
      clearPendingAuthentication();
    }

    const initializationRequestID = resolutionRequestID.current;
    let initialSessionSettled = false;
    const initializationTimeout = setTimeout(() => {
      if (!isMounted || initialSessionSettled) return;
      setSession(null);
      setProfile(null);
      setResolutionState("signedOut");
      setError(null);
      setIsLoading(false);
      setIsRestoringSession(false);
    }, AUTH_REQUEST_TIMEOUT_MS);

    const {
      data: { subscription },
    } = authClient.auth.onAuthStateChange((event, nextSession) => {
      if (!isMounted) return;
      if (event === "INITIAL_SESSION") {
        // The initial read below is the single source of truth for the first
        // render. Supabase can emit INITIAL_SESSION before or after this
        // subscriber is attached, so resolving it here would race getSession.
        return;
      }
      const installing = passwordInstallation.current;
      if (event === "SIGNED_IN" && installing && nextSession && installing.token === nextSession.access_token) {
        if (installing.cancelled || installing.generation !== resolutionRequestID.current ||
            installing.accountID !== nextSession.user.id.toLowerCase()) {
          installing.cancelled = true;
          // Discard a late SDK installation after cancellation/account change.
          // Cleanup is conditional so it cannot sign out a different current token.
          void Promise.resolve().then(async () => {
            const current = await authClient.auth.getSession();
            if (current.data.session?.access_token === installing.token) await authClient.auth.signOut({ scope: "local" });
          });
          return;
        }
        installing.accepted = true;
        passwordRequest.current = null;
      } else {
        cancelPasswordSignIn();
      }
      const wasInitializing = !initialSessionSettled;
      initialSessionSettled = true;
      clearTimeout(initializationTimeout);
      setIsRestoringSession(false);
      const currentAccount = profileImageCache.captureScope()?.accountID;
      const continuingAccountEvent = event === "MFA_CHALLENGE_VERIFIED" ||
        (!wasInitializing && (event === "TOKEN_REFRESHED" || event === "USER_UPDATED"));
      if (continuingAccountEvent && (!currentAccount || nextSession?.user.id.toLowerCase() !== currentAccount)) {
        // A delayed continuation must not restore an account after sign-out
        // or switching. Initial SDK token refresh during restoration is valid.
        resolutionRequestID.current += 1;
        accountAdmission.invalidate();
        profileImageCache.setAccount(null);
        setSession(null);
        setProfile(null);
        setWebAccessState("unknown");
        setMfaFactors([]);
        setMfaAssuranceLevel(null);
        setResolutionState("signedOut");
        setIsLoading(false);
        void Promise.resolve().then(() => authClient.auth.signOut({ scope: "local" }));
        return;
      }
      profileImageCache.setAccount(nextSession?.user.id ?? null);
      setSession(nextSession);
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") {
        setError(null);
      }
      if (event === "SIGNED_OUT") {
        void resolveSession(null);
        return;
      }
      // All non-initial session callbacks close admission, including
      // PASSWORD_RECOVERY. No callback inherits an earlier resolved account.
      {
        const callbackID = ++resolutionRequestID.current;
        accountAdmission.invalidate();
        profileImageCache.invalidate();
        setProfile(null);
        setMfaFactors([]);
        setMfaAssuranceLevel(null);
        setWebAccessState("unknown");
        setResolutionState("resolving");
        setIsLoading(true);
        // Supabase invokes this callback from its auth lock. Resolve outside
        // the callback so the profile query cannot deadlock a later operation.
        void Promise.resolve().then(() => {
          if (!isMounted || callbackID !== resolutionRequestID.current) return;
          return resolveSession(
            nextSession,
            pendingIntent.current,
            pendingExpectedUsername.current,
          );
        });
      }
    });

    void authClient.auth.getSession().then(({ data, error: sessionError }) => {
      if (!isMounted) return;
      initialSessionSettled = true;
      clearTimeout(initializationTimeout);
      setIsRestoringSession(false);
      if (initializationRequestID !== resolutionRequestID.current) return;
      if (callbackError) {
        setSession(null);
        setProfile(null);
        setResolutionState("signedOut");
        setError(callbackError);
        setIsLoading(false);
        return;
      }
      if (sessionError) {
        setSession(null);
        setProfile(null);
        setResolutionState("signedOut");
        setError(`Sign-in session could not be restored: ${sessionError.message}`);
        setIsLoading(false);
        return;
      }
      setSession(data.session);
      void resolveSession(
        data.session,
        pendingIntent.current,
        pendingExpectedUsername.current,
      );
    }).catch((sessionError: unknown) => {
      if (!isMounted) return;
      initialSessionSettled = true;
      clearTimeout(initializationTimeout);
      setIsRestoringSession(false);
      if (initializationRequestID !== resolutionRequestID.current) return;
      setError(`Sign-in session could not be restored: ${getErrorMessage(sessionError, "The session could not be read.")}`);
      setIsLoading(false);
    });

    return () => {
      isMounted = false;
      cancelPasswordSignIn();
      resolutionRequestID.current += 1;
      accountAdmission.invalidate();
      profileImageCache.setAccount(null);
      clearTimeout(initializationTimeout);
      subscription.unsubscribe();
    };
  }, [cancelPasswordSignIn, profileImageCache, resolveSession]);

  useEffect(() => {
    if (!session || resolutionState !== "resolved") return;
    const refreshAdmission = () => {
      if (document.visibilityState === "hidden") return;
      const scope = accountAdmission.capture();
      if (!scope || scope.token !== session.access_token) return;
      // Start the check before view refresh handlers. Their gated requests
      // share this in-flight decision. A clear result must not reset the auth
      // generation or cancel an action just because a confirm dialog focused
      // the window; restricted results close presentation synchronously.
      const requestID = resolutionRequestID.current;
      void accountAdmission.check(scope).then((decision) => {
        if (decision === "clear" && accountAdmission.isCurrent(scope)) void refreshWebAccess(requestID, true);
      }).catch(() => {});
    };
    for (const event of ["focus", "online", "pageshow"]) window.addEventListener(event, refreshAdmission, true);
    document.addEventListener("visibilitychange", refreshAdmission, true);
    const timer = window.setInterval(refreshAdmission, 60_000);
    return () => {
      for (const event of ["focus", "online", "pageshow"]) window.removeEventListener(event, refreshAdmission, true);
      document.removeEventListener("visibilitychange", refreshAdmission, true);
      window.clearInterval(timer);
    };
  }, [refreshWebAccess, resolutionState, session]);

  useEffect(() => {
    if (!supabase || !session || resolutionState !== "resolved") return;
    const client = supabase;
    const accountID = session.user.id;
    const scope = profileImageCache.captureScope();
    const authRequestID = resolutionRequestID.current;
    let active = true;
    let refreshID = 0;
    const refreshProfile = async () => {
      if (!active || authRequestID !== resolutionRequestID.current || !profileImageCache.isCurrent(scope) || profileImageCache.isCurrent(profileImageSavePending.current)) return;
      const requestID = ++refreshID;
      const saveID = profileImageSaveID.current;
      profileImageCache.invalidate(accountID);
      try {
        const { data, error: profileError } = await client.from("profiles")
          .select(PROFILE_FIELDS).eq("id", accountID).maybeSingle<ProfileRecord>();
        if (active && authRequestID === resolutionRequestID.current && requestID === refreshID && saveID === profileImageSaveID.current &&
            profileImageCache.isCurrent(scope) && !profileImageCache.isCurrent(profileImageSavePending.current) && !profileError && data?.id === accountID) {
          setProfile(data);
        }
      } catch {
        // Keep login usable if an optional profile-image refresh fails.
      }
    };
    const onFocus = () => {
      profileImageCache.invalidate();
      void refreshProfile();
    };
    const onVisibility = () => { if (document.visibilityState === "visible") onFocus(); };
    const channel = client.channel(`web-own-avatar-${accountID}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles", filter: `id=eq.${accountID}` }, () => void refreshProfile())
      .subscribe();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      void client.removeChannel(channel);
    };
  }, [profileImageCache, resolutionState, session]);

  const signIn = useCallback(async (
    provider: WebProvider,
    intent: AccountAuthenticationIntent,
    expectedUsername: string,
  ) => {
    if (!supabase) {
      setError(supabaseConfigurationIssue);
      return;
    }

    pendingLinkAccountID.current = null;
    clearPendingLinkAccount();
    pendingIntent.current = intent;
    pendingExpectedUsername.current = normalizeUsername(expectedUsername);
    writePendingAuthentication(intent, pendingExpectedUsername.current);
    setError(null);
    setIsLoading(true);
    const { error: signInError } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo:
          typeof window === "undefined"
            ? undefined
            : `${window.location.origin}/`,
      },
    });

    if (signInError) {
      clearPendingAuthentication();
      pendingIntent.current = "restoreSession";
      pendingExpectedUsername.current = null;
      setError(signInError.message);
      setIsLoading(false);
    }
  }, []);

  const requestEmailCode = useCallback(async (
    intent: "createAccount" | "signIn",
    expectedUsername: string,
    email: string,
  ) => {
    if (intent !== "createAccount") {
      setError("Email recovery is completed in the native app.");
      return false;
    }
    if (["mfaRequired", "recoveryRequired", "reauthenticationRequired", "securityUnavailable"].includes(resolutionState)) {
      setError("Recover your authenticator in the native toDō app.");
      return false;
    }
    if (!supabase) {
      setError(supabaseConfigurationIssue);
      return false;
    }

    const normalizedEmail = normalizeEmail(email);
    const normalizedUsername = normalizeUsername(expectedUsername);
    if (!normalizedUsername) {
      setError("Enter a valid username first.");
      return false;
    }
    if (!normalizedEmail) {
      setError("Enter a valid email address.");
      return false;
    }

    pendingIntent.current = intent;
    pendingExpectedUsername.current = normalizedUsername;
    writePendingAuthentication(intent, normalizedUsername, normalizedEmail);
    setError(null);

    const { error: otpError } = await supabase.auth.signInWithOtp({
      email: normalizedEmail,
      options: {
        shouldCreateUser: intent === "createAccount",
        emailRedirectTo:
          typeof window === "undefined"
            ? undefined
            : `${window.location.origin}/`,
      },
    });

    if (otpError) {
      setError(otpError.message);
      return false;
    }

    return true;
  }, [resolutionState]);

  const verifyEmailCode = useCallback(async (
    intent: "createAccount" | "signIn",
    expectedUsername: string,
    email: string,
    code: string,
  ) => {
    if (intent !== "createAccount") {
      setError("Email recovery is completed in the native app.");
      return false;
    }
    if (["mfaRequired", "recoveryRequired", "reauthenticationRequired", "securityUnavailable"].includes(resolutionState)) {
      setError("Recover your authenticator in the native toDō app.");
      return false;
    }
    if (!supabase) {
      setError(supabaseConfigurationIssue);
      return false;
    }

    const normalizedEmail = normalizeEmail(email);
    const normalizedUsername = normalizeUsername(expectedUsername);
    const normalizedCode = code.trim();
    if (!normalizedUsername || !normalizedEmail || !isValidEmailCode(normalizedCode)) {
      setError(`Enter the ${EMAIL_CODE_LENGTH}-digit code from your email.`);
      return false;
    }

    setError(null);
    const { data, error: verifyError } = await supabase.auth.verifyOtp({
      email: normalizedEmail,
      token: normalizedCode,
      type: "email",
    });
    if (verifyError || !data.session) {
      setError(verifyError?.message ?? "That verification code could not be accepted.");
      return false;
    }

    pendingIntent.current = intent;
    pendingExpectedUsername.current = normalizedUsername;
    setSession(data.session);
    await resolveSession(data.session, intent, normalizedUsername);
    return resolutionRequestID.current > 0 && resolutionState !== "accountMismatch";
  }, [resolutionState, resolveSession]);

  const signInWithPassword = useCallback(async (
    expectedUsername: string,
    password: string,
    totpCode: string,
  ) => {
    if (!supabase) {
      setError(supabaseConfigurationIssue);
      return false;
    }

    const normalizedUsername = normalizeUsername(expectedUsername);
    if (!normalizedUsername || !password || !/^\d{6}$/.test(totpCode)) {
      setError("Enter your username, password, and authenticator code.");
      return false;
    }
    if (passwordInstallation.current) return false;
    cancelPasswordSignIn();
    const controller = new AbortController();
    passwordRequest.current = controller;
    const generation = resolutionRequestID.current;
    setError(null);
    let installation: PasswordInstallation | null = null;
    let finishValidation: (() => void) | undefined;
    try {
      const { accountID, ...tokens } = await requestPasswordSession(
        supabaseConfiguration, { username: normalizedUsername, password, totpCode }, controller.signal,
      );
      if (controller.signal.aborted || passwordRequest.current !== controller || generation !== resolutionRequestID.current) return false;
      installation = { token: tokens.access_token, accountID, generation, cancelled: false, accepted: false };
      passwordInstallation.current = installation;
      const currentInstallation = installation;
      finishValidation = passwordSessionValidation.begin(tokens.access_token, () => currentInstallation.accepted ||
        (!currentInstallation.cancelled && !controller.signal.aborted && generation === resolutionRequestID.current), controller.signal);
      pendingIntent.current = "signIn";
      pendingExpectedUsername.current = normalizedUsername;
      writePendingAuthentication("signIn", normalizedUsername);
      const result = await supabase.auth.setSession(tokens);
      if (result.error && !installation.cancelled) {
        setError("Sign-in is unavailable. Try again later.");
        clearPendingAuthentication();
        return false;
      }
      // The SDK callback enters the unchanged Status/MFA/profile/entitlement resolver.
      return installation.accepted;
    } catch (error) {
      if (!controller.signal.aborted && passwordRequest.current === controller && generation === resolutionRequestID.current) {
        setError(error instanceof Error ? error.message : "Sign-in is unavailable. Try again later.");
      }
      return false;
    } finally {
      finishValidation?.();
      if (passwordRequest.current === controller) passwordRequest.current = null;
      if (passwordInstallation.current === installation) passwordInstallation.current = null;
    }
  }, [cancelPasswordSignIn]);

  const requireAAL2 = useCallback(async (
    action: string,
    requireEnrollment = false,
  ) => {
    if (!supabase || !session) {
      setError("Sign in before continuing.");
      return false;
    }

    setError(null);
    setIsLoading(true);
    const requestID = resolutionRequestID.current;
    try {
      const scope = accountAdmission.capture();
      if (!scope || scope.token !== session.access_token || await accountAdmission.check(scope) !== "clear") return false;
      if (requestID !== resolutionRequestID.current) return false;
      const mfaState = await refreshMFAState(requestID);
      if (requestID !== resolutionRequestID.current) return false;
      const hasRecentVerification =
        mfaState.currentLevel === "aal2" &&
        isRecentVerification(mfaState.verifiedAt, session.access_token);
      if (hasRecentVerification) return true;
      if (mfaState.factors.length === 0) {
        if (requireEnrollment) {
          setError(`Set up an authenticator in the native toDō app before you ${action}.`);
          return false;
        }
        return true;
      }

      setProfile(null);
      setWebAccessState("unknown");
      profileImageCache.invalidate();
      setResolutionState("mfaRequired");
      setError(`Verify your authenticator before you ${action}.`);
      return false;
    } catch (assuranceError) {
      if (requestID === resolutionRequestID.current) setError(getErrorMessage(assuranceError, "Your account security could not be checked."));
      return false;
    } finally {
      if (requestID === resolutionRequestID.current) setIsLoading(false);
    }
  }, [profileImageCache, refreshMFAState, session]);


  const signInWithPasskey = useCallback(async (expectedUsername: string) => {
    if (!supabase) {
      setError(supabaseConfigurationIssue);
      return false;
    }
    const normalizedUsername = normalizeUsername(expectedUsername);
    if (!normalizedUsername) {
      setError("Enter a valid username first.");
      return false;
    }

    setError(null);
    setIsLoading(true);
    const { data, error: passkeyError } = await supabase.auth.signInWithPasskey();
    if (passkeyError || !data.session) {
      setError(passkeyError?.message ?? "This passkey could not sign you in.");
      setIsLoading(false);
      return false;
    }

    pendingIntent.current = "signIn";
    pendingExpectedUsername.current = normalizedUsername;
    setSession(data.session);
    await resolveSession(data.session, "signIn", normalizedUsername);
    return true;
  }, [resolveSession]);


  const verifyMFA = useCallback(async (factorID: string, code: string) => {
    if (!supabase || !session || !factorID || !/^\d{6}$/.test(code.trim())) {
      setError("Enter the six-digit code from your authenticator app.");
      return false;
    }
    const scope = profileImageCache.captureScope();
    if (!scope || scope.accountID !== session.user.id.toLowerCase()) return false;

    setError(null);
    setIsLoading(true);
    try {
      const { error: verificationError } = await supabase.auth.mfa.challengeAndVerify({
        factorId: factorID,
        code: code.trim(),
      });
      if (verificationError) throw verificationError;
      if (!profileImageCache.isCurrent(scope)) return false;
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !data.session) {
        throw sessionError ?? new Error("The verified session could not be restored.");
      }
      if (!profileImageCache.isCurrent(scope) || data.session.user.id.toLowerCase() !== scope.accountID) return false;
      setSession(data.session);
      await resolveSession(
        data.session,
        pendingIntent.current,
        pendingExpectedUsername.current,
      );
      return true;
    } catch (verificationError) {
      if (profileImageCache.isCurrent(scope)) {
        setError(getErrorMessage(verificationError, "That authenticator code could not be verified."));
        setIsLoading(false);
      }
      return false;
    }
  }, [profileImageCache, resolveSession, session]);


  const completeAccountSetup = useCallback(async (username: string) => {
    if (!supabase || !session || !["needsUsername", "migrationRequired"].includes(resolutionState)) return false;
    const normalized = normalizeUsername(username);
    if (!normalized) {
      setError("Use 3–30 lowercase letters, numbers, periods, or underscores.");
      return false;
    }

    const scope = accountAdmission.capture();
    if (!scope || scope.accountID !== session.user.id.toLowerCase()) return false;
    const requestID = resolutionRequestID.current;
    setIsLoading(true);
    const { error: claimError } = await supabase.rpc("claim_account_username", {
      requested_username: normalized,
    });
    if (!accountAdmission.isCurrent(scope) || requestID !== resolutionRequestID.current) return false;
    if (claimError) {
      setError(claimError.message);
      setIsLoading(false);
      return false;
    }

    pendingIntent.current = "restoreSession";
    pendingExpectedUsername.current = normalized;
    clearPendingAuthentication();
    await resolveSession(session, "restoreSession", normalized);
    return true;
  }, [resolutionState, resolveSession, session]);

  const continueWithAuthenticatedAccount = useCallback(async () => {
    if (!session || !profile?.username) return false;
    pendingIntent.current = "restoreSession";
    pendingExpectedUsername.current = profile.username;
    clearPendingAuthentication();
    await resolveSession(session, "restoreSession", profile.username);
    return true;
  }, [profile, resolveSession, session]);

  const retryAccountResolution = useCallback(async () => {
    if (session) await resolveSession(session, "restoreSession");
  }, [resolveSession, session]);

  const saveProfileImage = useCallback(async (image: Blob) => {
    if (!supabase || !session?.user.id || resolutionState !== "resolved") {
      setError("Sign in to edit your profile.");
      return false;
    }
    if (webAccessState !== "granted") {
      setError("Web is read-only until toDō+ access is restored.");
      return false;
    }

    const userID = session.user.id;
    const scope = profileImageCache.captureScope();
    if (!scope || scope.accountID !== userID.toLowerCase() || profileImageCache.isCurrent(profileImageSavePending.current)) return false;
    const saveID = ++profileImageSaveID.current;
    const authRequestID = resolutionRequestID.current;
    const isCurrent = () => authRequestID === resolutionRequestID.current && profileImageCache.isCurrent(scope) && scope?.accountID === userID.toLowerCase() && saveID === profileImageSaveID.current;
    profileImageSavePending.current = scope;
    try {
      const updatedProfile = await savePrivateProfileImage(supabase, userID, image, isCurrent);
      if (!isCurrent()) return false;
      profileImageCache.invalidate(userID);
      setProfile(updatedProfile);
      setError(null);
      return true;
    } catch (imageError) {
      if (isCurrent()) {
        profileImageCache.invalidate(userID);
        setError(getErrorMessage(imageError, "Your profile image could not be saved."));
      }
      return false;
    } finally {
      // An earlier account's upload can finish after a new account starts its
      // own save. Only this operation may release its pending scope.
      if (profileImageSavePending.current === scope) profileImageSavePending.current = null;
    }
  }, [profileImageCache, resolutionState, session, webAccessState]);


  const signOut = useCallback(async () => {
    if (!supabase) return;
    cancelPasswordSignIn();
    accountAdmission.invalidate();
    resolutionRequestID.current += 1;
    profileImageCache.setAccount(null);
    setSession(null);
    setProfile(null);
      setMfaFactors([]);
      setMfaAssuranceLevel(null);
      setWebAccessState("unknown");
    setResolutionState("signedOut");
    pendingIntent.current = "restoreSession";
    pendingExpectedUsername.current = null;
    pendingLinkAccountID.current = null;
    clearPendingLinkAccount();
    clearPendingAuthentication();
    const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
    if (signOutError && signOutError.code !== "session_not_found") setError("Signed out of Web. Browser session cleanup could not be confirmed.");
  }, [cancelPasswordSignIn, profileImageCache]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session?.user ?? null,
      session,
      profileUsername: profile?.username ?? null,
      profileAvatarPath: session && profile && session.user.id.toLowerCase() === profile.id.toLowerCase()
        ? validateProfileImagePath(session.user.id, profile.avatar_path) : null,
      profileImageCache,
      accountSetupVersion: profile?.account_setup_version ?? null,
      mfaFactors,
      mfaAssuranceLevel,
      resolutionState,
      isResolved: resolutionState === "resolved",
      webAccessState,
      isLoading,
      isRestoringSession,
      isConfigured: Boolean(supabase),
      error: error ?? supabaseConfigurationIssue,
      signIn,
      requestEmailCode,
      verifyEmailCode,
      signInWithPassword,
      cancelPasswordSignIn,
      signInWithPasskey,
      verifyMFA,
      requireAAL2,
      completeAccountSetup,
      continueWithAuthenticatedAccount,
      saveProfileImage,
      signOut,
      retryAccountResolution,
    }),
    [
      completeAccountSetup,
      continueWithAuthenticatedAccount,
      error,
      isLoading,
      isRestoringSession,
      mfaAssuranceLevel,
      mfaFactors,
      profile,
      profileImageCache,
      resolutionState,
      saveProfileImage,
      session,
      webAccessState,
      signIn,
      requestEmailCode,
      verifyEmailCode,
      signInWithPassword,
      cancelPasswordSignIn,
      signInWithPasskey,
      requireAAL2,
      signOut,
      retryAccountResolution,
      verifyMFA,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function normalizeUsername(value: string | null | undefined): string | null {
  const normalized = value?.trim().replace(/^@/, "").toLowerCase() ?? "";
  if (!/^[a-z0-9._]{3,30}$/.test(normalized)) return null;
  if (normalized.startsWith(".") || normalized.endsWith(".")) return null;
  return normalized;
}

function normalizeEmail(value: string | null | undefined): string | null {
  const normalized = value?.trim().toLowerCase() ?? "";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ? normalized : null;
}

function readPendingAuthentication(): {
  intent: "signIn" | "createAccount";
  expectedUsername: string | null;
  email: string | null;
} | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.sessionStorage.getItem(pendingAuthenticationStorageKey);
    if (!value) return null;
    const parsed = JSON.parse(value) as {
      intent?: unknown;
      expectedUsername?: unknown;
      email?: unknown;
    };
    if (parsed.intent !== "signIn" && parsed.intent !== "createAccount") return null;
    return {
      intent: parsed.intent,
      expectedUsername:
        typeof parsed.expectedUsername === "string"
          ? normalizeUsername(parsed.expectedUsername)
          : null,
      email:
        typeof parsed.email === "string"
          ? normalizeEmail(parsed.email)
          : null,
    };
  } catch {
    return null;
  }
}

function writePendingAuthentication(
  intent: AccountAuthenticationIntent,
  expectedUsername: string | null,
  email: string | null = null,
) {
  if (typeof window === "undefined" || intent === "restoreSession") return;
  try {
    window.sessionStorage.setItem(
      pendingAuthenticationStorageKey,
      JSON.stringify({ intent, expectedUsername, email }),
    );
  } catch {
    // OAuth can still proceed when session storage is unavailable.
  }
}

function clearPendingAuthentication() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(pendingAuthenticationStorageKey);
  } catch {
    // Ignore storage cleanup failures; the authenticated session is primary.
  }
}

function clearPendingLinkAccount() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(pendingLinkAccountStorageKey);
  } catch {
    // Ignore storage cleanup failures; the fresh sign-in can continue.
  }
}

function readAuthCallbackError() {
  if (typeof window === "undefined") return null;
  const search = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const error = search.get("error") ?? hash.get("error");
  if (!error) return null;
  const description = search.get("error_description") ?? hash.get("error_description");
  return `Sign-in could not be completed: ${description ?? error}`;
}

function withTimeout<T>(promise: PromiseLike<T>, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timeoutID = setTimeout(() => reject(new Error(message)), AUTH_REQUEST_TIMEOUT_MS);
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timeoutID);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timeoutID);
        reject(error);
      },
    );
  });
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return fallback;
}


export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return context;
}
