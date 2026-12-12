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
  // deduction walks strictly backwards: last page's last slot first
  assert.deepEqual(
    plan.pages.map((p) => [p.pageIndex, p.slotIndexes.length]),
    [
      [2, 1],
      [1, 32],
      [0, 17],
    ],
  );
  assert.deepEqual(plan.pages[1].slotIndexes, [...Array(32).keys()].reverse());
  assert.deepEqual(
    plan.pages[2].slotIndexes,
    [...Array(32).keys()].slice(15).reverse(),
  );
  const result = deductStars(state, t, payload(50, "blue"), 104);
  assert.equal(result.ok, true);
  assert.equal(availableByType(child).blue, 15);
  assert.equal(availableByType(child).yellow, 5);
  assert.equal(state.history.at(-1).items.length, 50);
  assert.ok(result.items.every((i) => i.note === "批量操作" && i.at === 100));
  // deduction compacts the whole book: 15 blue + 5 redeemed + 5 yellow
  // now fill page 0 from slot 0, and the trailing pages are entirely empty
  const filled = child.pages.flatMap((p) =>
    p.slots.filter((s) => s.state !== "empty"),
  );
  assert.equal(filled.length, 25);
  assert.deepEqual(filled.map((s) => s.state), [
    ...Array(15).fill("star"),
    ...Array(5).fill("redeemed"),
    ...Array(5).fill("star"),
  ]);
  assert.deepEqual(filled.slice(15, 20).map((s) => s.type), Array(5).fill("blue"));
  assert.deepEqual(filled.slice(20).map((s) => s.type), Array(5).fill("yellow"));
  assert.ok(
    child.pages.slice(1).every((p) => p.slots.every((s) => s.state === "empty")),
  );
  // the untouched sibling child keeps its pre-deduction layout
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
test("deduction and redemption both consume the last page's last slot first", () => {
  // a 40-star reward fills page0 slots 0-31 then page1 slots 0-7
  const { state, child, target } = setup();
  rewardStars(state, target, payload(40, "yellow"), 100);
  const lastPageId = child.pages[1].id;
  const coords = (items) =>
    items.map((i) => [i.pageId === lastPageId ? 1 : 0, i.slotIndex]);
  const expected = [
    [1, 7],
    [1, 6],
    [1, 5],
    [1, 4],
    [1, 3],
  ];

  const deducted = deductStars(state, target, payload(5, "yellow"), 101);
  assert.equal(deducted.ok, true);
  assert.deepEqual(coords(deducted.items), expected);

  const s2 = setup();
  rewardStars(s2.state, s2.target, payload(40, "yellow"), 100);
  s2.state.wishes = [
    {
      id: "w2",
      name: "礼物",
      icon: "ic-gift",
      requirements: { yellow: 5 },
      cost: 5,
      done: false,
    },
  ];
  const redeemed = redeemWish(s2.state, s2.child.id, "w2", 101);
  assert.equal(redeemed.ok, true);
  assert.deepEqual(
    redeemed.items.map((i) => [
      i.pageId === s2.child.pages[1].id ? 1 : 0,
      i.slotIndex,
    ]),
    expected,
  );
});
test("mixed-color deduction removes only the target color and compacts the rest in order", () => {
  const { state, child, target } = setup();
  // 5 yellow then 5 blue then 5 yellow: [Y×5, B×5, Y×5] in slots 0..14
  rewardStars(state, target, payload(5, "yellow"), 100);
  rewardStars(state, target, payload(5, "blue"), 101);
  rewardStars(state, target, payload(5, "yellow"), 102);
  // capture identity AFTER all rewards (default book starts empty)
  const beforeIds = child.pages[0].slots
    .filter((s) => s.state === "star")
    .map((s) => s.stickerId);
  const beforeNotes = child.pages[0].slots
    .filter((s) => s.state === "star")
    .map((s) => s.note);

  const result = deductStars(state, target, payload(4, "blue"), 103);
  assert.equal(result.ok, true);
  assert.equal(result.items.length, 4);
  assert.ok(result.items.every((i) => i.type === "blue"));
  assert.deepEqual(result.items.map((i) => i.slotIndex), [9, 8, 7, 6]);

  // only the target-color star at slot 5 survives; all 10 yellow stay in order
  const filled = child.pages[0].slots.filter((s) => s.state !== "empty");
  assert.deepEqual(filled.map((s) => s.type), [
    ...Array(5).fill("yellow"),
    "blue",
    ...Array(5).fill("yellow"),
  ]);
  const kept = (_, i) => i < 6 || i > 9; // slots 9,8,7,6 were deducted
  assert.deepEqual(filled.map((s) => s.stickerId), beforeIds.filter(kept));
  assert.deepEqual(filled.map((s) => s.note), beforeNotes.filter(kept));
  assert.ok(child.pages[0].slots.slice(11).every((s) => s.state === "empty"));
});
test("redemption receipts follow stars to their compacted positions", () => {
  const { state, child, target } = setup();
  // put a gap in page 0: 5 yellow at slots 0-4, then empty 5-9, then 5 blue at 10-14
  rewardStars(state, target, payload(5, "yellow"), 100);
  const t = { ...target, pageId: child.pages[1].id };
  rewardStars(state, t, payload(5, "blue"), 101);
  const t0 = { ...target, pageId: child.pages[0].id };
  rewardStars(state, t0, payload(5, "blue"), 102);
  // remove 4 blue from page 1 tail to create a mid-book hole
  deductStars(state, t, payload(4, "blue"), 103);

  state.wishes = [
    {
      id: "w3",
      name: "礼物",
      icon: "ic-gift",
      requirements: { blue: 2 },
      cost: 2,
      done: false,
    },
  ];
  const redeemed = redeemWish(state, child.id, "w3", 104);
  assert.equal(redeemed.ok, true);
  const allFilled = child.pages.flatMap((p) => p.slots);
  for (const item of redeemed.items) {
    const page = child.pages.find((p) => p.id === item.pageId);
    const slot = page.slots[item.slotIndex];
    assert.equal(slot.state, "redeemed", "receipt coordinate points to the real slot");
    assert.equal(slot.stickerId, item.stickerId);
  }
  // no internal holes: all non-empty slots form one contiguous run from page 0 slot 0
  const states = allFilled.map((s) => s.state);
  const firstEmpty = states.indexOf("empty");
  assert.ok(
    firstEmpty < 0 || states.slice(firstEmpty).every((s) => s === "empty"),
  );
});
