import { test } from "node:test";
import assert from "node:assert/strict";
import { blockReason, isOpen } from "../lib/rules";
const egg = { veg_type: "egg" as const, jain_friendly: false, allergens: ["egg"] };
test("diet and allergens", () => {
  assert.ok(blockReason({ diet: "veg", allergens: [] }, egg));
  assert.equal(blockReason({ diet: "eggetarian", allergens: [] }, egg), null);
  assert.ok(blockReason({ diet: "nonveg", allergens: ["Eggs"] }, egg));
  assert.ok(blockReason({ diet: "nonveg", allergens: ["tree nuts"] }, { ...egg, allergens: ["tree_nut"] }));
});
test("hours in IST, past midnight", () => {
  const r = { is_open: true, open_hours: "18:00-02:00" };
  assert.equal(isOpen(r, new Date("2026-12-23T19:30:00Z")), true); // 01:00 IST
  assert.equal(isOpen(r, new Date("2026-12-23T06:30:00Z")), false); // 12:00 IST
  assert.equal(isOpen({ ...r, is_open: false }, new Date("2026-12-23T19:30:00Z")), false);
});
