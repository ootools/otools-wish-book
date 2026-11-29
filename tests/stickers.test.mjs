import test from "node:test";
import assert from "node:assert/strict";
import {
  STICKERS,
  emptyCounts,
  stickerLabel,
  totalCounts,
} from "../src/stickers.ts";
import {
  defaultState,
  normalizeState,
  rewardStars,
  deductStars,
  redeemWish,
  availableByType,
  saveRule,
} from "../src/model.ts";
import { earnedCount, buildBuckets } from "../src/statistics.ts";
import { presetCertificate, certificateHtml } from "../src/certificates.ts";
const NOW = new Date(2026, 10, 29, 12).getTime();
const setup = () => {
  const state = defaultState(),
    child = state.children[0];
  return {
    state,
    child,
    target: { childId: child.id, pageId: child.pages[0].id },
  };
};
test("eight sticker types include a separate colorful star; legacy rainbow is the diamond star", () => {
  assert.deepEqual(
    new Set(STICKERS.map((s) => s.type)),
    new Set([
      "yellow",
      "red",
      "orange",
      "purple",
      "blue",
      "green",
      "colorful",
      "rainbow",
    ]),
  );
  assert.equal(stickerLabel("red"), "红色星");
  assert.equal(stickerLabel("orange"), "橙色星");
  assert.equal(stickerLabel("rainbow"), "钻石星");
  assert.equal(stickerLabel("colorful"), "彩色星");
  assert.equal(emptyCounts().colorful, 0);
  assert.equal(emptyCounts().red, 0);
  assert.equal(emptyCounts().orange, 0);
  assert.equal(
    totalCounts({ yellow: 1, red: 2, orange: 3, rainbow: 4, colorful: 5 }),
    15,
  );
});
test("red and orange have independent cross-page rewards, deductions, wish requirements and rule snapshots", () => {
  const { state, child, target } = setup();
  const rule = saveRule(state, {
    name: "热情分享",
    type: "red",
    count: 35,
    enabled: true,
  });
  assert.ok(rule);
  assert.equal(
    rewardStars(
      state,
      target,
      { type: "red", count: 35, note: rule.name, ruleId: rule.id },
      NOW,
    ).ok,
    true,
  );
  assert.equal(
    rewardStars(
      state,
      target,
      { type: "orange", count: 4, note: "坚持运动" },
      NOW,
    ).ok,
    true,
  );
  assert.equal(
    rewardStars(
      state,
      target,
      { type: "rainbow", count: 2, note: "特别奖励" },
      NOW,
    ).ok,
    true,
  );
  assert.equal(
    deductStars(
      state,
      target,
      { type: "orange", count: 1, note: "未完成" },
      NOW + 1,
    ).ok,
    true,
  );
  assert.equal(availableByType(child).red, 35);
  assert.equal(availableByType(child).orange, 3);
  state.wishes = [
    {
      id: "mixed",
      name: "大心愿",
      icon: "ic-gift",
      cost: 39,
      requirements: { red: 35, orange: 3, rainbow: 1 },
      done: false,
    },
  ];
  const result = redeemWish(state, child.id, "mixed", NOW + 2);
  assert.equal(result.ok, true);
  assert.equal(result.items.length, 39);
  assert.equal(availableByType(child).red, 0);
  assert.equal(availableByType(child).orange, 0);
  assert.equal(availableByType(child).rainbow, 1);
  assert.equal(state.history[0].rule.type, "red");
  assert.equal(result.event.counts.orange, 3);
  assert.deepEqual(normalizeState(JSON.parse(JSON.stringify(state))), state);
});
test("existing rainbow balance, wish, rule and history identities are retained without reimporting", () => {
  const { state, child, target } = setup();
  rewardStars(
    state,
    target,
    { type: "rainbow", count: 3, note: "原彩虹奖励" },
    NOW,
  );
  state.wishes = [
    {
      id: "legacy",
      name: "旧心愿",
      icon: "ic-gift",
      cost: 2,
      requirements: { rainbow: 2 },
      done: false,
    },
  ];
  const rule = saveRule(state, {
    name: "旧彩虹规则",
    type: "rainbow",
    count: 1,
    enabled: true,
  });
  // A real previous-version history contains only the original five count keys.
  delete state.history[0].counts.red;
  delete state.history[0].counts.orange;
  delete state.history[0].counts.colorful;
  const source = JSON.parse(JSON.stringify(state));
  source.schemaVersion = 2;
  const restored = normalizeState(source);
  assert.equal(restored.schemaVersion, 4);
  assert.deepEqual(restored, { ...source, schemaVersion: 4 });
  assert.equal(restored.history.length, 1);
  assert.equal(restored.history[0].id, state.history[0].id);
  assert.equal(
    restored.children[0].pages[0].slots[0].stickerId,
    child.pages[0].slots[0].stickerId,
  );
  assert.equal(availableByType(restored.children[0]).rainbow, 3);
  assert.equal(availableByType(restored.children[0]).red, 0);
  assert.equal(restored.rules.find((r) => r.id === rule.id).type, "rainbow");
  assert.equal(redeemWish(restored, child.id, "legacy", NOW + 1).ok, true);
});
test("new colors participate in statistics and certificates with correct names and quantities", () => {
  const { state, target } = setup();
  rewardStars(state, target, { type: "red", count: 4, note: "阅读" }, NOW);
  rewardStars(state, target, { type: "orange", count: 3, note: "运动" }, NOW);
  assert.equal(
    earnedCount(
      state.history,
      target.childId,
      "2026-11-01",
      "2026-11-30",
      "red",
    ),
    4,
  );
  assert.equal(
    earnedCount(
      state.history,
      target.childId,
      "2026-11-01",
      "2026-11-30",
      "orange",
    ),
    3,
  );
  assert.equal(
    buildBuckets(state.history, {
      childId: target.childId,
      start: "2026-11-29",
      end: "2026-11-29",
      period: "day",
      type: "all",
    })[0].earned,
    7,
  );
  for (const [type, label] of [
    ["red", "红色星"],
    ["orange", "橙色星"],
    ["rainbow", "钻石星"],
    ["colorful", "彩色星"],
  ])
    assert.ok(
      certificateHtml(
        { ...presetCertificate("month"), type },
        "孩子",
        4,
      ).includes(label),
    );
});
