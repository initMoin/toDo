"use client";

import type { ReactNode } from "react";
import Link from "@/components/Link";
import { useSyncExternalStore } from "react";
import { Icon } from "@/components/Icon";
import { BrandText } from "@/components/BrandText";
import { spokenBrandLabel } from "@/lib/spokenBrand";
import { useAuth } from "@/features/auth/AuthProvider";
import { AccountSetupCard } from "@/features/auth/AccountSetupCard";
import { SignInCard } from "@/features/auth/SignInCard";
import { ProfileAvatar } from "@/features/account/ProfileAvatar";
import { LoadingCard } from "@/components/StateCard";

type AppFrameMode =
  | "home"
  | "todos"
  | "detail"
  | "stats"
  | "settings"
  | "settings-detail"
  | "settings-releases"
  | "account"
  | "account-detail"
  | "account-settings"
  | "account-profile"
  | "account-profile-settings";

function SiteHeader({ mode, title }: { mode: AppFrameMode; title?: string }) {
  const { user, profileUsername, profileAvatarPath, webAccessState } = useAuth();
  const username = profileUsername ?? "toDō account";

  if (mode === "home") {
    return (
      <header className="site-header site-header-home">
        <div className="site-header-home-brand">
          <span className="header-date"><TodayLabel /></span>
          <Link className="wordmark" href="/" aria-label={spokenBrandLabel("toDō home")}>
            <WordmarkName /><span className="wordmark-plus" aria-hidden="true">+</span>
          </Link>
        </div>
        <HeaderAccountActions mode={mode} username={username} user={user} avatarPath={profileAvatarPath} webAccessState={webAccessState} />
      </header>
    );
  }

  return (
    <header className={`site-header site-header-${mode}`}>
      <div className="site-header-side site-header-side-left">
        {mode === "detail" ? (
          <Link className="header-link header-icon-button" href="/todos" aria-label={spokenBrandLabel("Back to active toDōs")} title="Back to active toDōs">
            <Icon name="arrow-left" />
          </Link>
        ) : mode === "settings-detail" || mode === "settings-releases" || mode === "account-settings" ? (
          <Link className="header-link header-icon-button" href="/settings" aria-label="Back to Settings" title="Back to Settings">
            <Icon name="arrow-left" />
          </Link>
        ) : mode === "account-detail" ? (
          <Link className="header-link header-icon-button" href="/account" aria-label="Back to Account" title="Back to Account">
            <Icon name="arrow-left" />
          </Link>
        ) : mode === "account-profile-settings" ? (
          <Link className="header-link header-icon-button" href="/account?from=settings" aria-label="Back to Account" title="Back to Account">
            <Icon name="arrow-left" />
          </Link>
        ) : mode === "account-profile" ? (
          <Link className="header-link header-icon-button" href="/account" aria-label="Back to Account" title="Back to Account">
            <Icon name="arrow-left" />
          </Link>
        ) : (
          <Link className="header-link header-icon-button header-home-link" href="/" aria-label={spokenBrandLabel("toDō Home")} title="toDō Home">
            <Icon name="home" size={17} fill="currentColor" />
          </Link>
        )}
      </div>

      <div className="site-header-center">
        {mode === "todos" && !title ? (
          <>
            <span className="header-date"><TodayLabel /></span>
            <span className="wordmark" aria-hidden="true"><WordmarkName /></span>
            <span className="sr-only">{spokenBrandLabel("toDō")}</span>
          </>
        ) : (
          <span className="site-header-title">{title ?? <BrandText>{headerTitle(mode)}</BrandText>}</span>
        )}
      </div>

      <HeaderAccountActions mode={mode} username={username} user={user} avatarPath={profileAvatarPath} webAccessState={webAccessState} />
    </header>
  );
}

function WordmarkName() {
  return <span className="wordmark-name" dir="ltr">toD<span className="wordmark-o">ō</span></span>;
}

function headerTitle(mode: AppFrameMode) {
  switch (mode) {
    case "detail":
      return "your toDō";
    case "stats":
      return "stats";
    case "settings":
      return "settings";
    case "settings-detail":
      return "about toDō";
    case "settings-releases":
      return "release history";
    case "account":
    case "account-detail":
    case "account-settings":
      return "account";
    case "account-profile":
    case "account-profile-settings":
      return "my profile";
    default:
      return "toDō";
  }
}

function HeaderAccountActions({
  mode,
  username,
  user,
  avatarPath,
  webAccessState,
}: {
  mode: AppFrameMode;
  username: string;
  user: { id: string; user_metadata?: Record<string, unknown> } | null;
  avatarPath: string | null;
  webAccessState: ReturnType<typeof useAuth>["webAccessState"];
}) {
  return (
    <div className="site-header-side site-header-side-right">
      {user && mode === "home" && ["granted", "readOnly"].includes(webAccessState) ? (
        <>
          <Link className="header-profile-link" href="/account" aria-label={`Open @${username} Account`} title={`Open @${username} Account`}>
            <ProfileAvatar username={username} ownerID={user.id} avatarPath={avatarPath} size={46} />
          </Link>
          <Link className="header-link header-icon-button header-settings-link" href="/settings" aria-label="Settings" title="Settings">
            <Icon name="gear" size={18} strokeWidth={2.4} />
          </Link>
        </>
      ) : null}
    </div>
  );
}

function TodayLabel() {
  return useSyncExternalStore(
    () => () => {},
    formatToday,
    () => "Today",
  );
}

function formatToday() {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date());
}

export function AppFrame({
  children,
  mode = "home",
  title,
}: {
  children: ReactNode;
  mode?: AppFrameMode;
  title?: string;
}) {
  const { user, isResolved, isLoading, isRestoringSession, isConfigured, webAccessState, signOut } = useAuth();

  // Do not briefly mount account controls while browser session restoration
  // is pending, or expose direct Settings subviews to a signed-out visitor.
  if (!user && isConfigured) {
    return <div className="app-background">
      <SiteHeader mode={mode} title={title} />
      <main className="app-main">
        {isRestoringSession ? <div className="state-layout"><LoadingCard /></div> : <div className="auth-layout"><SignInCard /></div>}
      </main>
    </div>;
  }

  // Unresolved sessions must not mount protected route content or its effects.
  // This also covers direct URLs to Settings subviews during an MFA challenge.
  if (user && !isResolved) {
    return (
      <div className="app-background">
        <SiteHeader mode={mode} title={title} />
        <main className="app-main">
          {isLoading ? <div className="state-layout"><LoadingCard /></div> : <div className="auth-layout"><AccountSetupCard /></div>}
        </main>
      </div>
    );
  }

  if (user && isResolved && !["granted", "readOnly"].includes(webAccessState)) {
    return (
      <div className="app-background">
        <header className="site-header site-header-restricted">
          <span className="wordmark" aria-label="toDō">
            <WordmarkName /><span className="wordmark-plus" aria-hidden="true">+</span>
          </span>
        </header>
        <main className="app-main">
          <div className="state-layout">
            {webAccessState === "checking" ? <LoadingCard /> : (
              <section
                className={webAccessState === "denied" ? "restricted-access-card state-card-warning" : "restricted-access-card state-card-error"}
                aria-live="polite"
              >
                <span className="restricted-access-icon" aria-hidden="true">
                  <Icon name={webAccessState === "denied" ? "plus" : "alert"} size={28} />
                </span>
                <h2>{webAccessState === "denied" ? "toDō+ required" : webAccessState === "paused" ? "Web access paused" : "Web access unavailable"}</h2>
                <button
                  className="restricted-logout-button"
                  type="button"
                  aria-label="Log out"
                  title="Log out"
                  onClick={() => void signOut()}
                >
                  <Icon name="sign-out" size={22} />
                </button>
              </section>
            )}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="app-background">
      <SiteHeader mode={mode} title={title} />
      {user && isResolved && webAccessState === "readOnly" ? (
        <div className="web-access-banner" role="status">
          <Icon name="alert" size={16} />
          <span>Web is read-only while your toDō+ access is paused. Renew or restore access before making changes.</span>
        </div>
      ) : null}
      <main className="app-main">{children}</main>
    </div>
  );
}
