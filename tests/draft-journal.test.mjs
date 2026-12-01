import test from "node:test";
import assert from "node:assert/strict";
import { createDraftJournal } from "../src/draft-journal.ts";
function disk() {
  const values = new Map();
  return {
    get length() {
      return values.size;
    },
    key(i) {
      return [...values.keys()][i] ?? null;
    },
    getItem(k) {
      return values.get(k) ?? null;
    },
    setItem(k, v) {
      values.set(k, v);
    },
    removeItem(k) {
      values.delete(k);
    },
  };
}
test("one live view cannot clear a different view’s draft, including after opening a stale draft", () => {
  const shared = disk(),
    a = createDraftJournal(() => shared, "a"),
    b = createDraftJournal(() => shared, "b");
  a.set({ value: "A" });
  assert.deepEqual(b.get(), { value: "A" });
  b.set({ value: "B" });
  a.set({ value: "A plus" });
  b.clear();
  assert.deepEqual(createDraftJournal(() => shared, "c").get(), {
    value: "A plus",
  });
  a.clear();
  assert.equal(createDraftJournal(() => shared, "c").get(), null);
});
test("multiple distinct drafts are all recoverable, never silently merged or cleared", () => {
  const shared = disk(),
    a = createDraftJournal(() => shared, "a"),
    b = createDraftJournal(() => shared, "b");
  a.set({ value: "A" });
  b.set({ value: "B" });
  const c = createDraftJournal(() => shared, "c");
  assert.deepEqual(c.get(), { otherDrafts: [{ value: "A" }, { value: "B" }] });
  a.clear();
  assert.deepEqual(createDraftJournal(() => shared, "d").get(), { value: "B" });
});
