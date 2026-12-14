import { spokenBrandLabel } from "@/lib/spokenBrand";

/** Authored labels retain their visual spelling while exposing an English reading. */
export function BrandText({ children }: { children: string }) {
  const spoken = spokenBrandLabel(children);
  if (spoken === children) return children;
  return <><span aria-hidden="true">{children}</span><span className="sr-only">{spoken}</span></>;
}
