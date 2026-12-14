import assert from "node:assert/strict";
import test from "node:test";
import { spokenBrandLabel } from "../lib/spokenBrand.ts";

test("authored singular, plural and entitlement labels retain meaningful accessible names", () => {
  assert.equal(spokenBrandLabel("New toDō"), "New to-do");
  assert.equal(spokenBrandLabel("Active toDōs"), "Active to-dos");
  assert.equal(spokenBrandLabel("toDō+ required"), "to-do plus required");
});

test("unrelated authored labels and attribution are unchanged", () => {
  for (const label of ["Cancel", "Notes", "NanoDos", "moin.shift()", "to do"]) assert.equal(spokenBrandLabel(label), label);
});
