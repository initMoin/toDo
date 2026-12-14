"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import {
  cancelAppHandoff,
  exchangeAppHandoff,
  getAppHandoffStatus,
  isOpaqueHandoffValue,
  safeHandoffReturnTo,
} from "@/lib/appHandoff";

type HandoffState = "invalid" | "waiting" | "exchanging" | "expired" | "cancelled" | "error";

const HANDOFF_TIMEOUT_MS = 120_000;
const HANDOFF_POLL_MS = 1_200;

export function AppHandoffView({
  requestID,
  code,
  returnTo,
}: {
  requestID?: string;
  code?: string;
  returnTo?: string;
}) {
  const router = useRouter();
  const [state, setState] = useState<HandoffState>(() => {
    if (isOpaqueHandoffValue(code) || isOpaqueHandoffValue(requestID)) return "waiting";
    return "invalid";
  });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const cancelledRef = useRef(false);
  const didStartRef = useRef(false);
  const safeDestination = safeHandoffReturnTo(returnTo);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.history.replaceState({}, "", "/handoff");
    }
  }, []);

  useEffect(() => {
    if (
      didStartRef.current ||
      cancelledRef.current ||
      (!isOpaqueHandoffValue(code) && !isOpaqueHandoffValue(requestID))
    ) return;

    let isCurrent = true;
    const startedAt = Date.now();
    didStartRef.current = true;

    async function run() {
      try {
        if (isOpaqueHandoffValue(code)) {
          if (isCurrent) setState("exchanging");
          await exchangeAppHandoff(code);
          if (isCurrent) router.replace(safeDestination);
          return;
        }

        if (!isOpaqueHandoffValue(requestID)) {
          if (isCurrent) setState("invalid");
          return;
        }

        while (isCurrent && !cancelledRef.current && Date.now() - startedAt < HANDOFF_TIMEOUT_MS) {
          const response = await getAppHandoffStatus(requestID);
          if (response.status === "approved" && isOpaqueHandoffValue(response.exchange_code)) {
            setState("exchanging");
            await exchangeAppHandoff(response.exchange_code);
            if (isCurrent) router.replace(safeDestination);
            return;
          }
          if (response.status === "expired") {
            if (isCurrent) setState("expired");
            return;
          }
          if (response.status === "cancelled") {
            if (isCurrent) setState("cancelled");
            return;
          }
          await new Promise((resolve) => window.setTimeout(resolve, HANDOFF_POLL_MS));
        }

        if (isCurrent && !cancelledRef.current) setState("expired");
      } catch (error) {
        if (!isCurrent) return;
        setErrorMessage(error instanceof Error ? error.message : "The app handoff could not be completed.");
        setState("error");
      }
    }

    void run();
    return () => {
      isCurrent = false;
      cancelledRef.current = true;
    };
  }, [code, requestID, router, safeDestination]);

  async function handleCancel() {
    cancelledRef.current = true;
    if (isOpaqueHandoffValue(requestID)) {
      try {
        await cancelAppHandoff(requestID);
      } catch {
        // A cancelled browser view must not remain blocked by a best-effort cleanup failure.
      }
    }
    setState("cancelled");
  }

  return (
    <main className="handoff-shell">
      <span className="wordmark" aria-label="toDō">
        <span>toD</span><span className="wordmark-o">ō</span><span className="wordmark-plus" aria-hidden="true">+</span>
      </span>
      <section className={`handoff-card handoff-card-${state}`} aria-live="polite">
        <span className="handoff-icon" aria-hidden="true">
          <Icon name={state === "error" ? "alert" : state === "expired" || state === "cancelled" ? "close" : state === "exchanging" ? "reset" : "key"} size={28} />
        </span>
        <div className="handoff-copy">
          <p className="eyebrow">App handoff</p>
          <h1>{handoffTitle(state)}</h1>
          {state === "waiting" ? <p>Waiting for approval in toDō.</p> : null}
          {state === "exchanging" ? <p>Finishing sign-in.</p> : null}
          {state === "error" && errorMessage ? <p role="alert">{errorMessage}</p> : null}
          {state === "invalid" ? <p role="alert">This handoff link is incomplete.</p> : null}
          <div className="handoff-actions">
            {state === "waiting" ? (
              <button className="handoff-cancel-button" type="button" onClick={() => void handleCancel()}>
                <Icon name="close" size={17} /> Cancel
              </button>
            ) : null}
            {state !== "exchanging" && state !== "waiting" ? (
              <button className="primary-button" type="button" onClick={() => router.replace("/")}>
                <Icon name="arrow-left" size={17} /> Return to sign in
              </button>
            ) : null}
          </div>
        </div>
      </section>
    </main>
  );
}

function handoffTitle(state: HandoffState) {
  switch (state) {
    case "waiting":
      return "Approve in the app";
    case "exchanging":
      return "Signing you in";
    case "expired":
      return "Handoff expired";
    case "cancelled":
      return "Handoff cancelled";
    case "error":
      return "Handoff unavailable";
    default:
      return "Open toDō on your device";
  }
}
