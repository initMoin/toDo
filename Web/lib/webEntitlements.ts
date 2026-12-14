import type { Entitlement } from "./types";

export type WebEntitlementState = "granted" | "readOnly" | "paused" | "denied";

export function resolveWebEntitlementState(
  entitlements: Entitlement[],
  now = Date.now(),
): WebEntitlementState {
  const relevant = entitlements.filter((entitlement) =>
    ["todo_plus", "legacy_3_1"].includes(entitlement.entitlement_key),
  );

  if (relevant.some((entitlement) =>
    ["active", "grace"].includes(entitlement.status)
      && entitlement.access_mode === "full",
  )) {
    return "granted";
  }

  const readOnlyUntil = relevant
    .map((entitlement) => entitlement.web_read_only_until)
    .filter((value): value is string => Boolean(value))
    .map((value) => Date.parse(value))
    .filter((value) => Number.isFinite(value))
    .reduce((latest, value) => Math.max(latest, value), 0);

  if (readOnlyUntil > now) return "readOnly";
  if (relevant.length > 0) return "paused";
  return "denied";
}

export function hasWebPlusAccess(entitlements: Entitlement[]) {
  return resolveWebEntitlementState(entitlements) === "granted";
}

export function hasWebDataAccess(entitlements: Entitlement[]) {
  return ["granted", "readOnly"].includes(resolveWebEntitlementState(entitlements));
}
