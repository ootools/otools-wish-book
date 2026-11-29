import test from "node:test";
import assert from "node:assert/strict";
import {
  defaultState,
  normalizeState,
  rewardStars,
  deductStars,
  redeemWish,
  availableByType,
  removeBookPage,
  removeBookChild,
  saveRule,
  deleteRule,
  moveRule,
} from "../src/model.ts";

const NOW = new Date(2026, 10, 29, 10).getTime();
const fixture = () => {
  const state = defaultState();
  const child = state.children[0];
  return {
    state,
    child,
    target: { childId: child.id, pageId: child.pages[0].id },
  };
};

test("legacy slots migrate to yellow without losing original note, dates or completion", () => {
  const old = {
    children: [
      {
        id: "a",
        name: "豆豆",
        slots: [
          { state: "star", note: "阅读", at: NOW },
          { state: "redeemed", note: "兑换：书", at: NOW },
        ],
      },
    ],
    activeId: "a",
    wishes: [{ id: "w", name: "书", cost: 10, done: true, doneAt: NOW }],
  };
  const state = normalizeState(old);
  assert.equal(state.schemaVersion, 4);
  assert.equal(state.children[0].pages[0].slots.length, 32);
  assert.equal(state.children[0].pages[0].slots[0].type, "yellow");
  assert.equal(state.children[0].pages[0].slots[0].note, "阅读");
  assert.equal(state.wishes[0].requirements.yellow, 10);
  assert.equal(state.wishes[0].doneAt, NOW);
  assert.equal(state.history.length, 1);
  assert.equal(state.history[0].action, "import");
  assert.equal(state.history[0].at, null);
  assert.deepEqual(normalizeState(JSON.parse(JSON.stringify(state))), state);
});

test("normalization deduplicates pages and tolerates null slots without inventing rewards", () => {
  const s = normalizeState({
    children: [{ id: "a", pages: [null, { id: "page-1", slots: [null] }] }],
  });
  assert.equal(new Set(s.children[0].pages.map((p) => p.id)).size, 2);
  assert.equal(s.history.length, 0);
  assert.throws(() => normalizeState({ schemaVersion: 99 }), /版本/);
});

test("each of the eight sticker types has independent balance and provenance", () => {
  const { state, child, target } = fixture();
  for (const type of [
    "yellow",
    "red",
    "orange",
    "purple",
    "blue",
    "green",
    "colorful",
    "rainbow",
  ]) {
    const result = rewardStars(
      state,
      target,
      { type, count: 2, note: "阅读" },
      NOW,
    );
    assert.equal(result.ok, true);
    assert.equal(result.items.length, 2);
    assert.ok(
      result.items.every(
        (i) => i.stickerId && i.sourceEventId === result.event.id,
      ),
    );
    assert.equal(availableByType(child)[type], 2);
  }
  assert.equal(state.history.length, 8);
});

test("reward and deduction reject partial, invalid and wrong-target transactions", () => {
  const { state, child, target } = fixture();
  for (const count of [0, -1, 1.5, NaN, Infinity, 1000]) {
    assert.equal(
      rewardStars(state, target, { type: "yellow", count, note: "x" }, NOW).ok,
      false,
    );
  }
  assert.equal(
    rewardStars(
      state,
      { ...target, childId: "missing" },
      { type: "yellow", count: 1, note: "" },
      NOW,
    ).ok,
    false,
  );
  assert.equal(state.history.length, 0);
  rewardStars(state, target, { type: "blue", count: 3, note: "认真" }, NOW);
  const before = JSON.stringify(state);
  assert.equal(
    deductStars(state, target, { type: "yellow", count: 1, note: "x" }, NOW).ok,
    false,
  );
  assert.equal(
    deductStars(state, target, { type: "blue", count: 4, note: "x" }, NOW).ok,
    false,
  );
  assert.equal(JSON.stringify(state), before);
  const result = deductStars(
    state,
    target,
    { type: "blue", count: 2, note: "未收拾" },
    NOW + 1,
  );
  assert.equal(result.ok, true);
  assert.equal(availableByType(child).blue, 1);
  assert.equal(result.items[0].note, "认真");
  assert.equal(state.history[0].note, "认真");
  assert.equal(result.event.note, "未收拾");
});

test("mixed redemption spans pages atomically and preserves original reward data", () => {
  const { state, child, target } = fixture();
  rewardStars(state, target, { type: "yellow", count: 2, note: "睡觉" }, NOW);
  rewardStars(
    state,
    { ...target, pageId: child.pages[1].id },
    { type: "blue", count: 3, note: "读书" },
    NOW + 1,
  );
  state.wishes = [
    {
      id: "w",
      name: "野餐",
      icon: "ic-picnic",
      cost: 5,
      requirements: { yellow: 2, blue: 3 },
      done: false,
    },
  ];
  const result = redeemWish(state, child.id, "w", NOW + 2);
  assert.equal(result.ok, true);
  assert.equal(result.items.length, 5);
  assert.equal(new Set(result.items.map((i) => i.pageId)).size, 2);
  assert.equal(child.pages[0].slots[0].note, "睡觉");
  assert.equal(child.pages[0].slots[0].at, NOW);
  assert.equal(child.pages[0].slots[0].redeemedAt, NOW + 2);
  assert.equal(state.history.at(-1).wish.name, "野餐");
  assert.equal(availableByType(child).blue, 0);
  const snapshot = JSON.stringify(state);
  assert.equal(redeemWish(state, child.id, "w", NOW + 3).ok, false);
  assert.equal(JSON.stringify(state), snapshot);
});

test("enough total but wrong colors, or another child balance, never pays a wish", () => {
  const { state, child, target } = fixture();
  rewardStars(state, target, { type: "yellow", count: 10, note: "x" }, NOW);
  state.children.push({
    ...structuredClone(child),
    id: "other",
    name: "另一个孩子",
  });
  state.children[1].pages[0].slots[0].type = "rainbow";
  state.wishes = [
    {
      id: "w",
      name: "画册",
      icon: "ic-gift",
      cost: 2,
      requirements: { yellow: 1, rainbow: 1 },
      done: false,
    },
  ];
  const before = JSON.stringify(state);
  assert.equal(redeemWish(state, child.id, "w", NOW).ok, false);
  assert.equal(JSON.stringify(state), before);
});

test("rule editing and deleting cannot rewrite reward snapshots", () => {
  const { state, target } = fixture();
  const rule = saveRule(state, {
    name: "独立阅读",
    type: "purple",
    count: 3,
    enabled: true,
  });
  assert.ok(rule);
  rewardStars(
    state,
    target,
    { type: rule.type, count: rule.count, note: rule.name, ruleId: rule.id },
    NOW,
  );
  const before = structuredClone(state.history);
  saveRule(state, { ...rule, name: "新规则", count: 1 });
  deleteRule(state, rule.id);
  assert.deepEqual(state.history, before);
  assert.equal(state.history[0].rule.name, "独立阅读");
  assert.equal(
    saveRule(state, { name: "", type: "yellow", count: 1, enabled: true }),
    null,
  );
  const first = state.rules[0].id;
  moveRule(state, first, 1);
  assert.equal(state.rules[1].id, first);
});

test("page and child removal preserve history and stable remaining page ids", () => {
  const { state, child, target } = fixture();
  rewardStars(state, target, { type: "green", count: 1, note: "运动" }, NOW);
  const remainingIds = child.pages.slice(1).map((p) => p.id);
  removeBookPage(state, child.id, target.pageId, NOW + 1);
  assert.deepEqual(
    child.pages.map((p) => p.id),
    remainingIds,
  );
  assert.equal(state.history[0].items[0].pageId, target.pageId);
  assert.equal(state.history.at(-1).action, "remove-page");
  state.children.push({ ...structuredClone(child), id: "b", name: "其他" });
  child.name = "新名字";
  removeBookChild(state, child.id, NOW + 2);
  assert.equal(state.history[0].childName, "子涵");
  assert.equal(state.history.at(-1).childName, "新名字");
  assert.equal(state.history.at(-1).action, "remove-child");
  assert.equal(removeBookChild(state, "b", NOW + 3), false);
});

test("removal distinguishes invalidated available stars from already redeemed stickers", () => {
  const { state, child, target } = fixture();
  rewardStars(state, target, { type: "yellow", count: 3, note: "阅读" }, NOW);
  state.wishes = [
    {
      id: "w",
      name: "书",
      icon: "ic-gift",
      cost: 1,
      requirements: { yellow: 1 },
      done: false,
    },
  ];
  redeemWish(state, child.id, "w", NOW + 1);
  removeBookPage(state, child.id, target.pageId, NOW + 2);
  assert.equal(state.history.at(-1).invalidatedCounts.yellow, 2);
  assert.equal(
    state.history.at(-1).items.filter((i) => i.state === "redeemed").length,
    1,
  );
});
