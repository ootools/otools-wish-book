import test from "node:test";
import assert from "node:assert/strict";
import {
  defaultState,
  planStarOperation,
  rewardStars,
  deductStars,
  availableByType,
  saveRule,
  redeemWish,
} from "../src/model.ts";
import { MAX_OPERATION_COUNT } from "../src/types.ts";
const setup = () => {
  const state = defaultState();
  const child = state.children[0];
  return {
    state,
    child,
    target: { childId: child.id, pageId: child.pages[0].id },
  };
};
const payload = (count, type = "yellow") => ({ count, type, note: "批量操作" });
test("70 stars span existing pages with preview matching one committed event", () => {
  const { state, child, target } = setup();
  const before = JSON.stringify(state);
  const plan = planStarOperation(state, target, payload(70), "reward");
  assert.equal(plan.ok, true);
  assert.equal(plan.newPageCount, 0);
  assert.deepEqual(
    plan.pages.map((p) => p.slotIndexes.length),
    [32, 32, 6],
  );
  assert.equal(JSON.stringify(state), before);
  const result = rewardStars(state, target, payload(70), 100);
  assert.equal(result.ok, true);
  assert.equal(result.items.length, 70);
  assert.equal(state.history.length, 1);
  assert.equal(state.history[0].counts.yellow, 70);
  assert.equal(availableByType(child).yellow, 70);
  assert.deepEqual(
    result.items.map((i) => [i.pageId, i.slotIndex]),
    plan.pages.flatMap((p) => p.slotIndexes.map((i) => [p.pageId, i])),
  );
});
test("reward starts at current page, reuses earlier empty slots then creates only needed pages", () => {
  const { state, child, target } = setup();
  rewardStars(state, target, payload(31), 100);
  const t = { ...target, pageId: child.pages[1].id };
  const before = JSON.stringify(state);
  const plan = planStarOperation(state, t, payload(100, "blue"), "reward");
  assert.deepEqual(
    plan.pages.map((p) => [p.pageIndex, p.slotIndexes.length, p.isNew]),
    [
      [1, 32, false],
      [2, 32, false],
      [0, 1, false],
      [3, 32, true],
      [4, 3, true],
    ],
  );
  assert.equal(plan.newPageCount, 2);
  assert.equal(JSON.stringify(state), before);
  const oldIds = child.pages.map((p) => p.id);
  const result = rewardStars(state, t, payload(100, "blue"), 101);
  assert.equal(result.ok, true);
  assert.equal(child.pages.length, 5);
  assert.deepEqual(
    child.pages.slice(0, 3).map((p) => p.id),
    oldIds,
  );
  assert.equal(new Set(child.pages.map((p) => p.id)).size, 5);
  assert.equal(state.history.at(-1).items.length, 100);
});
test("cross-page deduction is atomic and excludes redeemed and other colors and children", () => {
  const { state, child, target } = setup();
  rewardStars(state, target, payload(70, "blue"), 100);
  rewardStars(state, target, payload(5, "yellow"), 101);
  state.wishes = [
    {
      id: "w",
      name: "礼物",
      icon: "ic-gift",
      requirements: { blue: 5 },
      cost: 5,
      done: false,
    },
  ];
  redeemWish(state, child.id, "w", 102);
  state.children.push({ ...structuredClone(child), id: "other" });
  const before = JSON.stringify(state);
  const bad = deductStars(state, target, payload(66, "blue"), 103);
  assert.equal(bad.ok, false);
  assert.match(bad.error, /还差 1/);
  assert.equal(JSON.stringify(state), before);
  const t = { ...target, pageId: child.pages[2].id };
  const plan = planStarOperation(state, t, payload(50, "blue"), "deduct");
  assert.deepEqual(
    plan.pages.map((p) => [p.pageIndex, p.slotIndexes.length]),
    [
      [2, 6],
      [0, 27],
      [1, 17],
    ],
  );
  const result = deductStars(state, t, payload(50, "blue"), 104);
  assert.equal(result.ok, true);
  assert.equal(availableByType(child).blue, 15);
  assert.equal(availableByType(child).yellow, 5);
  assert.equal(state.history.at(-1).items.length, 50);
  assert.ok(result.items.every((i) => i.note === "批量操作" && i.at === 100));
  assert.equal(
    child.pages[0].slots.filter((s) => s.state === "redeemed").length,
    5,
  );
  assert.equal(availableByType(state.children[1]).blue, 65);
});
test("custom quantity and rules share bounded integer validation", () => {
  const { state, child, target } = setup();
  assert.equal(MAX_OPERATION_COUNT, 999);
  for (const n of [0, -1, 1.5, NaN, Infinity, 1000]) {
    const before = JSON.stringify(state);
    assert.equal(rewardStars(state, target, payload(n)).ok, false);
    assert.equal(JSON.stringify(state), before);
  }
  const rule = saveRule(state, {
    name: "长期进步奖励",
    type: "rainbow",
    count: 70,
    enabled: true,
  });
  assert.ok(rule);
  assert.equal(
    rewardStars(state, target, { ...payload(999, "rainbow"), ruleId: rule.id })
      .ok,
    true,
  );
  assert.equal(child.pages.length, 32);
  assert.equal(state.history[0].rule.count, 70);
  assert.equal(deductStars(state, target, payload(999, "rainbow")).ok, true);
  assert.equal(availableByType(child).rainbow, 0);
  assert.equal(
    planStarOperation(
      state,
      { ...target, pageId: "gone" },
      payload(1),
      "reward",
    ).ok,
    false,
  );
});
