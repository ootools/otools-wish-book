import test from "node:test";
import { createAudioProbe } from "./helpers/audio-context.mjs";
import assert from "node:assert/strict";
import { build } from "vite";
import vue from "@vitejs/plugin-vue";
import { Window } from "happy-dom";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const win = new Window({ url: "http://localhost:6592" });
for (const key of [
  "window",
  "document",
  "navigator",
  "localStorage",
  "Element",
  "HTMLElement",
  "SVGElement",
  "Node",
  "Event",
  "MouseEvent",
])
  Object.defineProperty(globalThis, key, {
    value:
      key === "window" ? win : key === "document" ? win.document : win[key],
    configurable: true,
  });
const audioProbe = createAudioProbe();
win.AudioContext = audioProbe.AudioContext;
const disk = new Map();
let cloud = null,
  offline = false,
  hostFailure = false,
  authCalls = 0,
  cacheFailure = false,
  modeGate = null,
  authExpired = false;
win.otools = {
  apiVersion: 6,
  getPluginLocalStateValue: async (_, key) =>
    structuredClone(disk.get(key) ?? null),
  savePluginLocalStateValue: async (_, key, value) => {
    if (hostFailure || (cacheFailure && key === "wish-book:test-account"))
      throw Error("disk full");
    if (key === "wish-book:mode" && modeGate) await modeGate;
    disk.set(key, structuredClone(value));
  },
  fetchUserServerTemporaryToken: async () => {
    authCalls++;
    if (authExpired) {
      const e = Error("宿主未登录");
      e.reason = "not_logged_in";
      throw e;
    }
    return { token: "test-token", openid: "test-account" };
  },
};
globalThis.fetch = async (_, options) => {
  if (offline) throw Error("offline");
  if (authExpired)
    return {
      status: 401,
      text: async () => JSON.stringify({ code: 401, msg: "登录已过期" }),
    };
  const b = JSON.parse(options.body);
  if ("value" in b) cloud = JSON.parse(b.value);
  return {
    status: 200,
    text: async () =>
      JSON.stringify({
        code: 200,
        data: { value: cloud ? JSON.stringify(cloud) : null },
      }),
  };
};
const output = await build({
  configFile: false,
  plugins: [vue()],
  logLevel: "silent",
  build: {
    write: false,
    minify: false,
    target: "es2022",
    lib: {
      entry: new URL("./fixtures/ui-entry.ts", import.meta.url).pathname,
      formats: ["es"],
      fileName: "ui-test",
    },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
const temp = await mkdtemp(join(tmpdir(), "wish-book-ui-"));
const bundle = (Array.isArray(output) ? output[0] : output).output.find(
  (x) => x.type === "chunk",
).code;
await writeFile(join(temp, "bundle.mjs"), bundle);
const mod = await import(pathToFileURL(join(temp, "bundle.mjs")).href);
const { store, defaultState, nextTick, createApp, App } = mod;
const tick = async () => {
  await nextTick();
  await store.flushPersist();
  await nextTick();
};
const buttons = () => [...document.querySelectorAll("button")];
async function click(text, scope = document) {
  const b = [...scope.querySelectorAll("button")].find(
    (b) => b.textContent.trim() === text,
  );
  assert.ok(b, `missing button ${text}`);
  assert.equal(b.disabled, false, `disabled ${text}`);
  b.click();
  await tick();
}
async function input(selector, value) {
  const el = document.querySelector(selector);
  assert.ok(el, selector);
  el.value = String(value);
  el.dispatchEvent(new win.Event("input", { bubbles: true }));
  el.dispatchEvent(new win.Event("change", { bubbles: true }));
  await tick();
}
const app = createApp(App);
document.body.innerHTML = '<div id="app"></div>';
app.mount("#app");
await store.initialize();
await tick();

test("local startup does not call login, whole-book total, five-color reward, cross-page redemption and history UI", async () => {
  assert.equal(authCalls, 0);
  await click("存折", document.querySelector("nav"));
  await click("＋ 奖励星星");
  await click("紫色星", document.querySelector("[role=dialog]"));
  await input("#reward-count", 2);
  await input("#reward-note", "独立阅读");
  const beforeAudio = audioProbe.nodes.length;
  await click("贴上星星");
  assert.equal(
    audioProbe.nodes.length - beforeAudio,
    4,
    "two actual stickers, two coin chimes",
  );
  assert.equal(store.bookBalance.value.purple, 2);
  assert.equal(store.state.value.history.length, 1);
  await click("第 2 页");
  await click("＋ 奖励星星");
  await click("蓝色星", document.querySelector("[role=dialog]"));
  await input("#reward-count", 3);
  await click("贴上星星");
  assert.match(document.querySelector(".count-big").textContent, /5/);
  assert.ok(document.querySelector('[aria-label="播报星星总数"]'));
  await click("心愿", document.querySelector("nav"));
  await click("＋ 新增心愿");
  await input("#wish-name", "组合礼物");
  await input("#need-yellow", 0);
  await input("#need-purple", 2);
  await input("#need-blue", 3);
  await click("保存心愿");
  const card = [...document.querySelectorAll(".wish-card")].find((e) =>
    e.textContent.includes("组合礼物"),
  );
  await click("兑换心愿", card);
  await click("确认兑换");
  assert.equal(store.state.value.history.at(-1).action, "redeem");
  assert.equal(
    new Set(store.state.value.history.at(-1).items.map((i) => i.pageId)).size,
    2,
  );
  assert.equal(store.bookTotal.value, 5);
  assert.equal(store.bookBalance.value.blue, 0);
  const slot = document.querySelector(".star-slot.redeemed");
  slot.click();
  await tick();
  assert.match(document.body.textContent, /原始原因|查看 3 颗/);
  assert.match(document.body.textContent, /兑换：组合礼物/);
});
test("rules apply quantity and color, snapshots survive edits, day/week/month chart and certificate eligibility", async () => {
  await click("规则", document.querySelector("nav"));
  await click("＋ 新增规则");
  await input("#rule-name", "运动半小时");
  await click("绿色星", document.querySelector("[role=dialog]"));
  await input("#rule-count", 4);
  await click("保存规则");
  await click("存折", document.querySelector("nav"));
  await click("第 3 页");
  await click("＋ 奖励星星");
  await click("运动半小时 · 绿色星 × 4");
  const beforeAudio = audioProbe.nodes.length;
  await click("贴上星星");
  assert.equal(
    audioProbe.nodes.length - beforeAudio,
    8,
    "rule rewards also sound once per star",
  );
  assert.equal(store.bookBalance.value.green, 4);
  assert.equal(store.state.value.history.at(-1).rule.name, "运动半小时");
  const rule = store.state.value.rules.find((r) => r.name === "运动半小时");
  store.upsertRule({ ...rule, name: "新规则" });
  await tick();
  assert.equal(store.state.value.history.at(-1).rule.name, "运动半小时");
  await click("统计", document.querySelector("nav"));
  assert.ok(document.querySelector('svg[aria-label^="星星表现"]'));
  assert.match(document.querySelector(".metric-grid").textContent, /9/);
  const selects = document.querySelectorAll(".filters select");
  for (const v of ["week", "month", "day"]) {
    selects[0].value = v;
    selects[0].dispatchEvent(new win.Event("change", { bubbles: true }));
    await tick();
    assert.ok(document.querySelector(".data-table tbody tr"));
  }
  await click("奖状", document.querySelector("nav"));
  assert.equal(
    buttons().find((b) => b.textContent.trim() === "打印奖状").disabled,
    true,
  );
  await input("#cert-type", "all");
  await input("#cert-threshold", 1);
  assert.equal(
    buttons().find((b) => b.textContent.trim() === "打印奖状").disabled,
    false,
  );
  assert.ok(document.querySelector("iframe").srcdoc.includes("A4 landscape"));
});
test("captured reward target stays fixed after page switch and local persistence survives initialize", async () => {
  await click("存折", document.querySelector("nav"));
  const original = store.currentTarget();
  await click("＋ 奖励星星");
  store.setActivePage(0);
  await tick();
  assert.match(
    document.querySelector("[role=dialog] .hint").textContent,
    /第 3 页/,
  );
  await click("贴上星星");
  assert.equal(
    store.state.value.history.at(-1).items[0].pageId,
    original.pageId,
  );
  const before = JSON.parse(JSON.stringify(store.state.value));
  await store.initialize();
  assert.deepEqual(JSON.parse(JSON.stringify(store.state.value)), before);
});
test("a rapid double click on reward confirmation commits exactly once", async () => {
  await click("存折", document.querySelector("nav"));
  await click("＋ 奖励星星");
  const count = store.state.value.history.length;
  const button = buttons().find((b) => b.textContent === "贴上星星");
  button.click();
  button.click();
  await tick();
  assert.equal(store.state.value.history.length, count + 1);
});
test("cancelled, failed and muted rewards cannot play a coin sequence", async () => {
  await click("存折", document.querySelector("nav"));
  await click("＋ 奖励星星");
  const beforeCancel = audioProbe.nodes.length;
  await click("取消", document.querySelector("[role=dialog]"));
  assert.equal(audioProbe.nodes.length, beforeCancel);
  await click("＋ 奖励星星");
  await input("#reward-count", 1000);
  const invalidButton = buttons().find(
    (b) => b.textContent.trim() === "贴上星星",
  );
  assert.equal(invalidButton.disabled, true);
  invalidButton.click();
  await tick();
  assert.equal(audioProbe.nodes.length, beforeCancel);
  await click("取消", document.querySelector("[role=dialog]"));
  await click("🔊 音效开");
  await click("＋ 奖励星星");
  await input("#reward-count", 3);
  const beforeMute = audioProbe.nodes.length;
  const historyBefore = store.state.value.history.length;
  await click("贴上星星");
  assert.equal(audioProbe.nodes.length, beforeMute);
  assert.equal(
    store.state.value.history.length,
    historyBefore + 1,
    "muting still rewards the stars",
  );
  await click("🔇 音效关");
});
test("cloud and local modes remain separate; failed cloud writes recover before stale remote", async () => {
  const local = JSON.parse(JSON.stringify(store.state.value));
  await store.setStorageMode("cloud");
  assert.equal(store.bookTotal.value, 0);
  offline = true;
  store.reward(store.currentTarget(), {
    type: "rainbow",
    count: 2,
    note: "云端奖励",
  });
  await tick();
  assert.equal(store.saveStatus.value.state, "error");
  assert.equal(disk.get("wish-book:test-account:pending").pending, true);
  offline = false;
  await store.initialize();
  assert.equal(store.bookBalance.value.rainbow, 2);
  assert.equal(cloud.history.at(-1).note, "云端奖励");
  await store.setStorageMode("local");
  assert.deepEqual(JSON.parse(JSON.stringify(store.state.value)), local);
});
test("failed local bridge is visible and recovery journal survives reinitialize", async () => {
  hostFailure = true;
  store.reward(store.currentTarget(), {
    type: "yellow",
    count: 1,
    note: "恢复测试",
  });
  await tick();
  assert.equal(store.saveStatus.value.state, "error");
  hostFailure = false;
  await store.initialize();
  await tick();
  assert.equal(store.state.value.history.at(-1).note, "恢复测试");
  assert.equal(store.saveStatus.value.state, "saved");
});
test("legacy cloud migration is persisted once so reload cannot recreate history identities", async () => {
  cloud = {
    children: [
      {
        id: "legacy",
        name: "旧孩子",
        slots: [{ state: "star", note: "旧奖励" }],
      },
    ],
    activeId: "legacy",
    wishes: [],
  };
  disk.delete("wish-book:test-account");
  disk.delete("wish-book:test-account:pending");
  localStorage.removeItem("wish-book:test-account:journal");
  await store.setStorageMode("cloud");
  const first = store.state.value.history[0].id;
  assert.equal(cloud.schemaVersion, 3);
  await store.initialize();
  assert.equal(store.state.value.history[0].id, first);
  await store.setStorageMode("local");
});
test("cloud load keeps newer remote data when writing the local cache fails", async () => {
  cloud = defaultState();
  cloud.children[0].name = "云端新名字";
  disk.set("wish-book:test-account", defaultState());
  disk.delete("wish-book:test-account:pending");
  localStorage.removeItem("wish-book:test-account:journal");
  cacheFailure = true;
  await store.setStorageMode("cloud");
  cacheFailure = false;
  const loadedName = store.activeChild.value.name;
  await store.retryPersist();
  const remoteName = cloud.children[0].name;
  await store.setStorageMode("local");
  assert.equal(loadedName, "云端新名字");
  assert.equal(remoteName, "云端新名字");
});
test("switching modes locks all mutations immediately before asynchronous writes", async () => {
  let release;
  modeGate = new Promise((r) => (release = r));
  const target = store.currentTarget();
  const switching = store.setStorageMode("cloud");
  const during = store.status.value;
  const reward = store.reward(target, {
    type: "yellow",
    count: 1,
    note: "should be blocked",
  });
  const oldCount = store.state.value.children.length;
  store.upsertChild({ name: "should be blocked" });
  const nextCount = store.state.value.children.length;
  release();
  modeGate = null;
  await switching;
  await store.setStorageMode("local");
  assert.equal(during, "loading");
  assert.equal(reward.ok, false);
  assert.equal(nextCount, oldCount);
});
test("certificate configurations persist independently for each preset", async () => {
  await click("奖状", document.querySelector("nav"));
  await input("#cert-title", "我的月度奖状");
  await click("保存模板设置");
  await input("#cert-template", "week");
  await input("#cert-title", "我的周奖状");
  await click("保存模板设置");
  await input("#cert-template", "month");
  assert.equal(document.querySelector("#cert-title").value, "我的月度奖状");
  await input("#cert-template", "week");
  assert.equal(document.querySelector("#cert-title").value, "我的周奖状");
});
test("expired cloud login surfaces a login prompt while keeping the pending snapshot", async () => {
  await store.setStorageMode("cloud");
  authExpired = true;
  store.reward(store.currentTarget(), {
    type: "yellow",
    count: 1,
    note: "登录恢复奖励",
  });
  await tick();
  const prompted = store.loginPrompt.value;
  const pending = disk.get("wish-book:test-account:pending");
  authExpired = false;
  await store.initialize();
  assert.ok(prompted);
  assert.equal(pending.pending, true);
  assert.equal(cloud.history.at(-1).note, "登录恢复奖励");
  await store.setStorageMode("local");
});
test("failed legacy migration cannot reopen an older cache for editing", async () => {
  cloud = {
    children: [
      { id: "legacy-2", name: "待迁移的云端孩子", slots: [{ state: "star" }] },
    ],
    activeId: "legacy-2",
    wishes: [],
  };
  disk.set("wish-book:test-account", defaultState());
  disk.delete("wish-book:test-account:pending");
  localStorage.removeItem("wish-book:test-account:journal");
  cacheFailure = true;
  await store.setStorageMode("cloud");
  const during = store.status.value;
  cacheFailure = false;
  await store.initialize();
  assert.equal(store.activeChild.value.name, "待迁移的云端孩子");
  await store.setStorageMode("local");
  assert.equal(during, "error");
});
test("custom batch reward previews new pages and receipt navigation never rewards twice", async () => {
  await store.setStorageMode("local");
  const previous = JSON.parse(JSON.stringify(store.state.value));
  try {
    store.state.value = defaultState();
    await store.persist();
    await tick();
    await click("存折", document.querySelector("nav"));
    await click("＋ 奖励星星");
    await click("自定义", document.querySelector("[role=dialog]"));
    assert.equal(document.activeElement.id, "reward-count");
    await input("#reward-count", 100);
    const preview = document.querySelector('[aria-label="跨页操作预览"]');
    assert.ok(preview);
    assert.match(preview.textContent, /新增 1 页/);
    assert.equal(preview.querySelectorAll("li").length, 4);
    assert.equal(
      store.activeChild.value.pages.length,
      3,
      "preview is read-only",
    );
    await click("贴上星星");
    assert.equal(store.activeChild.value.pages.length, 4);
    assert.equal(store.bookTotal.value, 100);
    assert.equal(store.state.value.history.length, 1);
    assert.equal(store.pageIndex.value, 0);
    const receipt = document.querySelector('[aria-label="本次星星操作"]');
    assert.ok(receipt);
    assert.match(receipt.textContent, /100 颗/);
    const audioBefore = audioProbe.nodes.length;
    await click("第 4 页 +4", receipt);
    assert.equal(store.pageIndex.value, 3);
    assert.equal(document.querySelectorAll(".star-slot.just-stuck").length, 4);
    assert.equal(store.state.value.history.length, 1);
    assert.equal(audioProbe.nodes.length, audioBefore);
    await store.initialize();
    await tick();
    assert.equal(store.bookTotal.value, 100);
    assert.equal(store.state.value.history.length, 1);
    await click("＋ 奖励星星");
    await click("取消", document.querySelector("[role=dialog]"));
    assert.equal(store.activeChild.value.pages.length, 4);
  } finally {
    store.state.value = previous;
    await store.persist();
    await tick();
  }
});
test("custom batch deduction previews pages, preserves empty pages and blocks insufficient balance", async () => {
  const previous = JSON.parse(JSON.stringify(store.state.value));
  try {
    store.state.value = defaultState();
    store.reward(store.currentTarget(), {
      count: 100,
      type: "blue",
      note: "批量预存",
    });
    store.setActivePage(3);
    await tick();
    await click("存折", document.querySelector("nav"));
    await click("－ 扣除星星");
    await click("蓝色星", document.querySelector("[role=dialog]"));
    await click("自定义");
    await input("#reward-count", 70);
    const preview = document.querySelector('[aria-label="跨页操作预览"]');
    assert.match(preview.textContent, /第 4 页/);
    assert.equal(preview.querySelectorAll("li").length, 4);
    await click("确认扣除");
    assert.equal(store.bookBalance.value.blue, 30);
    assert.equal(store.activeChild.value.pages.length, 4);
    assert.equal(store.pageIndex.value, 3);
    assert.equal(store.state.value.history.at(-1).items.length, 70);
    const receipt = document.querySelector('[aria-label="本次星星操作"]');
    await click("第 2 页 −32", receipt);
    assert.equal(store.pageIndex.value, 1);
    assert.equal(
      document.querySelectorAll(".star-slot.just-deducted").length,
      32,
    );
    await click("－ 扣除星星");
    await click("蓝色星", document.querySelector("[role=dialog]"));
    await input("#reward-count", 31);
    const before = JSON.stringify(store.state.value);
    assert.match(document.querySelector("[role=dialog]").textContent, /还差 1/);
    assert.equal(
      buttons().find((b) => b.textContent.trim() === "确认扣除").disabled,
      true,
    );
    await click("取消", document.querySelector("[role=dialog]"));
    assert.equal(JSON.stringify(store.state.value), before);
    store.upsertChild({ name: "另一个孩子" });
    await tick();
    assert.equal(document.querySelector('[aria-label="本次星星操作"]'), null);
  } finally {
    store.state.value = previous;
    await store.persist();
    await tick();
  }
});
test("full starting pages jump to the first affected page and obsolete receipts disappear", async () => {
  const previous = JSON.parse(JSON.stringify(store.state.value));
  try {
    store.state.value = defaultState();
    store.reward(store.currentTarget(), {
      count: 32,
      type: "yellow",
      note: "已满",
    });
    await tick();
    await click("存折", document.querySelector("nav"));
    await click("＋ 奖励星星");
    await input("#reward-count", 3);
    await click("贴上星星");
    assert.equal(store.pageIndex.value, 1);
    assert.match(
      document.querySelector('[aria-label="本次星星操作"]').textContent,
      /第 2 页/,
    );
    const childId = store.activeChild.value.id;
    store.upsertWish({
      id: "receipt-wish",
      name: "新心愿",
      requirements: { yellow: 1 },
    });
    store.redeem("receipt-wish", childId);
    await tick();
    assert.ok(
      document.querySelector('[aria-label="本次星星操作"]') === null,
      "a later transaction invalidates old slot highlights",
    );
    await click("规则", document.querySelector("nav"));
    await click("＋ 新增规则");
    await input("#rule-name", "整月进步");
    await input("#rule-count", 70);
    await click("保存规则");
    await click("存折", document.querySelector("nav"));
    await click("＋ 奖励星星");
    await click("整月进步 · 黄色星 × 70");
    assert.equal(document.querySelector("#reward-count").value, "70");
    assert.match(
      document.querySelector('[aria-label="跨页操作预览"]').textContent,
      /70 颗/,
    );
    await click("贴上星星");
    assert.equal(store.state.value.history.at(-1).rule.count, 70);
    const pageId = store.activePage.value.id;
    const tabIndex = store.activeChild.value.pages.findIndex(
      (p) => p.id === pageId,
    );
    store.removePage(tabIndex);
    await tick();
    assert.equal(document.querySelector('[aria-label="本次星星操作"]'), null);
  } finally {
    store.state.value = previous;
    await store.persist();
    await tick();
  }
});
test("red, orange and cool stars are available throughout rewards, wishes, rules, history, charts and awards", async () => {
  const previous = JSON.parse(JSON.stringify(store.state.value));
  try {
    store.state.value = defaultState();
    await store.persist();
    await tick();
    await click("存折", document.querySelector("nav"));
    for (const label of ["红色星", "橙色星", "炫酷星"]) {
      await click("＋ 奖励星星");
      const picker = document.querySelector(".sticker-picker");
      assert.equal(picker.querySelectorAll("button").length, 7);
      await click(label, document.querySelector("[role=dialog]"));
      await input("#reward-count", 2);
      await click("贴上星星");
    }
    assert.equal(store.bookBalance.value.red, 2);
    assert.equal(store.bookBalance.value.orange, 2);
    assert.equal(store.bookBalance.value.rainbow, 2);
    const cool = document.querySelector('.star-slot svg[aria-label="炫酷星"]');
    assert.ok(cool?.classList.contains("is-cool"));
    assert.ok(cool.querySelector(".cool-halo"));
    assert.ok(cool.querySelector(".cool-sparkles"));
    assert.ok(cool.querySelector(".cool-sheen"));
    const ids = [...document.querySelectorAll(".sticker-icon [id]")].map(
      (el) => el.id,
    );
    assert.equal(
      ids.length,
      new Set(ids).size,
      "SVG paint/clip IDs remain unique",
    );
    await click("心愿", document.querySelector("nav"));
    await click("＋ 新增心愿");
    await input("#wish-name", "七彩心愿");
    await input("#need-yellow", 0);
    await input("#need-red", 1);
    await input("#need-orange", 1);
    await input("#need-rainbow", 1);
    await click("保存心愿");
    const card = [...document.querySelectorAll(".wish-card")].find((el) =>
      el.textContent.includes("七彩心愿"),
    );
    await click("兑换心愿", card);
    await click("确认兑换");
    assert.equal(store.bookBalance.value.red, 1);
    assert.equal(store.bookBalance.value.orange, 1);
    assert.equal(store.bookBalance.value.rainbow, 1);
    const grey = document.querySelector(
      '.star-slot.redeemed svg[aria-label="炫酷星"]',
    );
    assert.ok(grey);
    assert.ok(!grey.classList.contains("is-cool"));
    assert.ok(!grey.querySelector(".cool-halo"), "redeemed stars do not glow");
    assert.ok(!grey.querySelector(".cool-sparkles"));
    await click("规则", document.querySelector("nav"));
    await click("＋ 新增规则");
    await input("#rule-name", "红星规则");
    await click("红色星", document.querySelector("[role=dialog]"));
    await click("保存规则");
    assert.equal(store.state.value.rules.at(-1).type, "red");
    await click("日志", document.querySelector("nav"));
    assert.ok(
      document.querySelector(".filters").textContent.includes("炫酷星"),
    );
    assert.ok(
      document.querySelector(".filters").textContent.includes("红色星"),
    );
    await click("统计", document.querySelector("nav"));
    const types = document.querySelectorAll(".filters select")[1];
    assert.ok(types.textContent.includes("橙色星"));
    types.value = "orange";
    types.dispatchEvent(new win.Event("change", { bubbles: true }));
    await tick();
    assert.equal(document.querySelector(".metric-grid b").textContent, "2");
    await click("奖状", document.querySelector("nav"));
    await input("#cert-type", "red");
    assert.ok(
      document.querySelector("#cert-type").textContent.includes("炫酷星"),
    );
    assert.ok(document.querySelector("iframe").srcdoc.includes("红色星"));
    await store.initialize();
    await tick();
    assert.equal(store.bookBalance.value.red, 1);
    assert.equal(store.bookBalance.value.orange, 1);
    assert.equal(store.bookBalance.value.rainbow, 1);
  } finally {
    store.state.value = previous;
    await store.persist();
    await tick();
  }
});
test("five-color cloud migration preserves original history with a backup and writes a protected schema", async () => {
  const local = JSON.parse(JSON.stringify(store.state.value));
  const old = defaultState();
  old.schemaVersion = 2;
  old.children[0].pages[0].slots[0] = {
    state: "star",
    type: "rainbow",
    stickerId: "old-rainbow",
    sourceEventId: "old-event",
    note: "原彩虹星",
  };
  old.history = [
    {
      id: "old-event",
      childId: old.activeId,
      childName: old.children[0].name,
      action: "reward",
      at: 100,
      note: "原彩虹星",
      counts: { yellow: 0, purple: 0, blue: 0, green: 0, rainbow: 1 },
      items: [],
    },
  ];
  cloud = structuredClone(old);
  disk.delete("wish-book:test-account");
  disk.delete("wish-book:test-account:pending");
  disk.delete("wish-book:test-account:backup-v2");
  localStorage.removeItem("wish-book:test-account:journal");
  await store.setStorageMode("cloud");
  assert.equal(store.state.value.schemaVersion, 3);
  assert.equal(cloud.schemaVersion, 3);
  assert.deepEqual(disk.get("wish-book:test-account:backup-v2"), old);
  assert.equal(store.bookBalance.value.rainbow, 1);
  assert.equal(store.state.value.history.length, 1);
  assert.equal(store.state.value.history[0].id, "old-event");
  await store.initialize();
  assert.equal(store.state.value.history.length, 1);
  await store.setStorageMode("local");
  assert.deepEqual(JSON.parse(JSON.stringify(store.state.value)), local);
});
test("future cloud schema cannot fall back to a writable stale cache", async () => {
  cloud = { schemaVersion: 99 };
  await store.setStorageMode("cloud");
  assert.equal(store.status.value, "error");
  assert.match(store.lastError.value, /版本/);
});
test.after(async () => {
  app.unmount();
  await win.happyDOM.abort();
  await rm(temp, { recursive: true, force: true });
});
