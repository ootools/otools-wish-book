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
const dataRows = new Map(),
  dataWrites = [];
const attachmentId = "12345678-abcd-1234-abcd-1234567890ab";
const attachmentUrl = `otools-attachment://localhost/${attachmentId}`;
const rowKey = ({ type, id }) => `${type}:${id}`;
let cloud = null,
  offline = false,
  hostFailure = false,
  authCalls = 0,
  cacheFailure = false,
  modeGate = null,
  authExpired = false,
  avatarUploadAttempts = [],
  avatarUploadUnauthorized = false,
  avatarUploadRejected = false,
  alternateAccount = false,
  changeAccountOnUnauthorized = false;
win.otools = {
  apiVersion: 12,
  data: {
    async list({ type }) {
      return {
        items: [...dataRows.values()]
          .filter((r) => r.type === type)
          .map((r) => structuredClone(r)),
        next: null,
      };
    },
    async get(request) {
      return structuredClone(dataRows.get(rowKey(request)) ?? null);
    },
    async put(request) {
      if (hostFailure) throw Error("disk full");
      const key = rowKey(request),
        old = dataRows.get(key);
      if ((old?.revision ?? 0) !== request.expectedRevision)
        throw { code: "conflict" };
      const row = {
        type: request.type,
        id: request.id,
        revision: request.expectedRevision + 1,
        deleted: false,
        data: structuredClone(request.data),
      };
      dataRows.set(key, row);
      dataWrites.push(structuredClone(request));
      return structuredClone(row);
    },
  },
  attachments: {
    async importImage(request) {
      assert.ok(
        dataRows.get(rowKey({ type: request.type, id: request.recordId })),
      );
      assert.equal(request.dataBase64, "/9j/2Q==");
      return {
        id: attachmentId,
        mimeType: "image/jpeg",
        name: "avatar.jpg",
        size: 4,
        sha256: "f".repeat(64),
      };
    },
    async getUrl(id) {
      assert.equal(id, attachmentId);
      return attachmentUrl;
    },
  },
  async uploadFile({ accessKey, name, mimeType, dataBase64, ...unexpected }) {
    assert.deepEqual(unexpected, {});
    assert.equal(name, "avatar.jpg");
    assert.equal(mimeType, "image/jpeg");
    assert.equal(dataBase64, "/9j/2Q==");
    avatarUploadAttempts.push(accessKey);
    if (avatarUploadUnauthorized) {
      avatarUploadUnauthorized = false;
      if (changeAccountOnUnauthorized) alternateAccount = true;
      throw { code: 401, message: "已过期" };
    }
    if (avatarUploadRejected) throw { code: 422, message: "头像上传失败" };
    return { driver: "oss", key: cloudAvatarKey, url: cloudAvatarUrl };
  },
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
    return {
      token: alternateAccount ? "other-token" : "test-token",
      openid: alternateAccount ? "other-account" : "test-account",
    };
  },
};
const avatarJpeg = "data:image/jpeg;base64,/9j/2Q==";
const cloudAvatarKey = `public/tenant-42/otools/otools-wish-book/${"a".repeat(48)}.jpg`;
const cloudAvatarUrl = `https://cdn.example.com/${cloudAvatarKey}`;
globalThis.fetch = async (url, options) => {
  assert.match(
    url,
    /\/wishbook\/book\/data$/,
    "only book metadata may use plugin-side fetch",
  );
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
  await new Promise((resolve) => setImmediate(resolve));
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
async function openMenu() {
  const trigger = document.querySelector('button[aria-label="打开功能菜单"]');
  assert.ok(trigger, "hamburger menu trigger exists");
  if (trigger.getAttribute("aria-expanded") !== "true") {
    trigger.click();
    await tick();
  }
  const menu = document.querySelector('[role="menu"]');
  assert.ok(menu, "dropdown is open");
  return menu;
}
async function navigate(label) {
  await click(label, await openMenu());
}
// Reset tests by swapping isolated broker fixtures, not by overwriting the
// ledger with a mutable snapshot (which production correctly refuses).
async function freshLocalFixture() {
  await tick();
  const previous = [...dataRows.entries()];
  dataRows.clear();
  await store.initialize();
  await tick();
  return async () => {
    await tick();
    dataRows.clear();
    for (const [key, row] of previous) dataRows.set(key, row);
    await store.initialize();
    await tick();
  };
}
async function input(selector, value) {
  const el = document.querySelector(selector);
  assert.ok(el, selector);
  el.value = String(value);
  el.dispatchEvent(new win.Event("input", { bubbles: true }));
  el.dispatchEvent(new win.Event("change", { bubbles: true }));
  await tick();
}
async function selectRule(text, scope = document) {
  const el = scope.querySelector("#reward-rule");
  assert.ok(el, "rule select exists");
  const option = [...el.options].find((o) => o.textContent.trim() === text);
  assert.ok(option, `missing rule option ${text}`);
  el.value = option.value;
  el.dispatchEvent(new win.Event("change", { bubbles: true }));
  await tick();
}
const app = createApp(App);
document.body.innerHTML = '<div id="app"></div>';
app.mount("#app");
await store.initialize();
await tick();

test("hamburger replaces top toolbar, sits after child picker, and provides accessible dropdown actions", async () => {
  assert.ok(!document.querySelector(".app-toolbar"), "old top toolbar removed");
  assert.ok(!document.querySelector('[role="menu"]'), "menu starts closed");
  await navigate("存折");
  const header = document.querySelector(".book-page .page-head");
  const actions = header.querySelector(".header-actions");
  assert.ok(actions);
  assert.ok(
    actions
      .querySelector(".child-picker")
      .compareDocumentPosition(actions.querySelector(".app-menu")) &
      win.Node.DOCUMENT_POSITION_FOLLOWING,
    "menu follows child picker",
  );
  const title = header.querySelector(".page-title-row");
  assert.ok(title.querySelector("h2").textContent.includes("的存折"));
  assert.equal(title.querySelector(".save-label").textContent, "已保存");
  for (const label of ["心愿", "规则", "日志", "统计", "奖状", "存折"]) {
    const menu = await openMenu();
    assert.ok(menu.querySelector('[aria-current="page"]'));
    await click(label, menu);
    assert.ok(
      !document.querySelector('[role="menu"]'),
      "navigation closes menu",
    );
    assert.ok(
      document.querySelector('button[aria-label="打开功能菜单"]'),
      "each destination keeps menu access",
    );
  }
  const menu = await openMenu();
  const items = [...menu.querySelectorAll('[role^="menuitem"]')];
  assert.equal(document.activeElement, items[0]);
  menu.dispatchEvent(
    new win.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
  );
  await tick();
  assert.equal(document.activeElement, items[1]);
  menu.dispatchEvent(
    new win.KeyboardEvent("keydown", { key: "End", bubbles: true }),
  );
  await tick();
  assert.equal(document.activeElement, items.at(-1));
  await click("🔊 音效开", menu);
  assert.equal(localStorage.getItem("wish-book:sound"), "off");
  assert.ok(!document.querySelector('[role="menu"]'));
  await click("🔇 音效关", await openMenu());
  let exported = null;
  const anchorClick = win.HTMLAnchorElement.prototype.click;
  win.HTMLAnchorElement.prototype.click = function () {
    exported = this.download;
  };
  try {
    await click("导出备份", await openMenu());
    assert.match(exported, /心愿存折备份.*\.json/);
    assert.ok(!document.querySelector('[role="menu"]'));
  } finally {
    win.HTMLAnchorElement.prototype.click = anchorClick;
  }
  await openMenu();
  document.body.dispatchEvent(new win.Event("pointerdown", { bubbles: true }));
  await tick();
  assert.ok(!document.querySelector('[role="menu"]'));
  const again = await openMenu();
  again.dispatchEvent(
    new win.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  await tick();
  assert.ok(!document.querySelector('[role="menu"]'));
  assert.equal(
    document.activeElement.getAttribute("aria-label"),
    "打开功能菜单",
  );
  store.saveStatus.value = { state: "saving" };
  await nextTick();
  assert.equal(
    document.querySelector(".page-title-row .save-label").textContent,
    "保存中",
  );
  store.saveStatus.value = { state: "error", error: "测试保存失败" };
  await nextTick();
  assert.equal(
    document.querySelector(".page-title-row .save-label").textContent,
    "保存失败",
  );
  assert.ok(
    document.querySelector(".save-error").textContent.includes("测试保存失败"),
  );
  await click("重试保存");
  assert.equal(
    document.querySelector(".page-title-row .save-label").textContent,
    "已保存",
  );
  assert.ok(!document.querySelector(".save-error"));
  await click("孩子设置");
  assert.ok(document.querySelector('button[aria-label="打开功能菜单"]'));
  await navigate("存折");
  await click("＋ 奖励星星");
  assert.ok(
    document
      .querySelector('button[aria-label="打开功能菜单"]')
      .closest("[inert]"),
    "modal makes header controls inert",
  );
  await click("取消", document.querySelector('[role="dialog"]'));
});
test("local startup does not call login, whole-book total, colored rewards, cross-page redemption and history UI", async () => {
  assert.equal(authCalls, 0);
  await navigate("存折");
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
  await navigate("心愿");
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
  await navigate("规则");
  await click("＋ 新增规则");
  await input("#rule-name", "运动半小时");
  await click("绿色星", document.querySelector("[role=dialog]"));
  await input("#rule-count", 4);
  await click("保存规则");
  await navigate("存折");
  await click("第 3 页");
  await click("＋ 奖励星星");
  await selectRule("运动半小时 · 绿色星 × 4");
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
  await navigate("统计");
  assert.ok(document.querySelector('svg[aria-label^="星星表现"]'));
  assert.match(document.querySelector(".metric-grid").textContent, /9/);
  const selects = document.querySelectorAll(".filters select");
  for (const v of ["week", "month", "day"]) {
    selects[0].value = v;
    selects[0].dispatchEvent(new win.Event("change", { bubbles: true }));
    await tick();
    assert.ok(document.querySelector(".data-table tbody tr"));
  }
  await navigate("奖状");
  assert.ok(
    document.querySelector("iframe").srcdoc.includes("预览 · 尚未达标"),
  );
  assert.equal(
    Boolean(document.querySelector(".certificate-print-root")),
    false,
  );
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
  const srcdoc = document.querySelector("iframe").srcdoc;
  assert.ok(srcdoc.includes("A4 landscape"));
  assert.ok(!srcdoc.includes("预览 · 尚未达标"));
  const printPaper = document.querySelector(
    ".certificate-print-root .certificate-paper",
  );
  assert.ok(printPaper);
  assert.equal(printPaper.classList.contains("certificate--honor"), true);
  assert.match(srcdoc, /data-art="laurels"/);
  assert.equal(
    printPaper.querySelector("svg").getAttribute("data-art"),
    "laurels",
  );
  const holder = document.querySelector(".certificate-preview");
  const frame = holder.querySelector("iframe");
  for (const width of [640, 320]) {
    Object.defineProperty(holder, "clientWidth", {
      configurable: true,
      value: width,
    });
    window.dispatchEvent(new win.Event("resize"));
    await nextTick();
    assert.equal(
      frame.style.transform,
      `scale(${width / ((297 * 96) / 25.4)})`,
    );
  }
});
test("captured reward target stays fixed after page switch and local persistence survives initialize", async () => {
  await navigate("存折");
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
  await navigate("存折");
  await click("＋ 奖励星星");
  const count = store.state.value.history.length;
  const button = buttons().find((b) => b.textContent === "贴上星星");
  button.click();
  button.click();
  await tick();
  assert.equal(store.state.value.history.length, count + 1);
});
test("cancelled, failed and muted rewards cannot play a coin sequence", async () => {
  await navigate("存折");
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
  await click("🔊 音效开", await openMenu());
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
  await click("🔇 音效关", await openMenu());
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
  assert.equal(cloud.schemaVersion, 4);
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
  await navigate("奖状");
  await input("#cert-title", "我的月度奖状");
  await click("保存模板设置");
  await input("#cert-template", "week");
  await input("#cert-title", "我的周奖状");
  await click("保存模板设置");
  await input("#cert-template", "month");
  assert.equal(document.querySelector("#cert-title").value, "我的月度奖状");
  await input("#cert-template", "week");
  assert.equal(document.querySelector("#cert-title").value, "我的周奖状");
  assert.match(
    document.querySelector("iframe").srcdoc,
    /data-art="constellation"/,
  );
  await input("#cert-template", "custom");
  assert.match(document.querySelector("iframe").srcdoc, /data-art="botanical"/);
  assert.match(
    document.querySelector(".certificate-preview-head").textContent,
    /绿色成长/,
  );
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
  const restore = await freshLocalFixture();
  try {
    await store.persist();
    await tick();
    await navigate("存折");
    await click("＋ 奖励星星");
    assert.ok(
      document.querySelector("#reward-count"),
      "count input is directly editable",
    );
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
    await restore();
  }
});
test("custom batch deduction previews pages, preserves empty pages and blocks insufficient balance", async () => {
  const restore = await freshLocalFixture();
  try {
    store.reward(store.currentTarget(), {
      count: 100,
      type: "blue",
      note: "批量预存",
    });
    store.setActivePage(3);
    await tick();
    await navigate("存折");
    await click("－ 扣除星星");
    await click("蓝色星", document.querySelector("[role=dialog]"));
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
    await restore();
  }
});
test("full starting pages jump to the first affected page and obsolete receipts disappear", async () => {
  const restore = await freshLocalFixture();
  try {
    store.reward(store.currentTarget(), {
      count: 32,
      type: "yellow",
      note: "已满",
    });
    await tick();
    await navigate("存折");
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
    await navigate("规则");
    await click("＋ 新增规则");
    await input("#rule-name", "整月进步");
    await input("#rule-count", 70);
    await click("保存规则");
    await navigate("存折");
    await click("＋ 奖励星星");
    await selectRule("整月进步 · 黄色星 × 70");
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
    await restore();
  }
});
test("red, orange, colorful and diamond stars are available throughout rewards, wishes, rules, history, charts and awards", async () => {
  const restore = await freshLocalFixture();
  try {
    await store.persist();
    await tick();
    await navigate("存折");
    for (const label of ["红色星", "橙色星", "彩色星", "钻石星"]) {
      await click("＋ 奖励星星");
      const picker = document.querySelector(".sticker-picker");
      assert.equal(picker.querySelectorAll("button").length, 8);
      await click(label, document.querySelector("[role=dialog]"));
      await input("#reward-count", 2);
      await click("贴上星星");
    }
    assert.equal(store.bookBalance.value.red, 2);
    assert.equal(store.bookBalance.value.orange, 2);
    assert.equal(store.bookBalance.value.rainbow, 2);
    const diamond = document.querySelector(
      '.star-slot svg[aria-label="钻石星"]',
    );
    assert.ok(diamond?.classList.contains("is-diamond"));
    assert.ok(diamond.querySelector(".diamond-halo"));
    assert.ok(diamond.querySelector(".diamond-sparkles"));
    assert.ok(diamond.querySelector(".diamond-sheen"));
    assert.ok(diamond.querySelectorAll(".diamond-confetti > *").length >= 8);
    const colorful = document.querySelector(
      '.star-slot svg[aria-label="彩色星"]',
    );
    assert.ok(colorful?.classList.contains("is-colorful"));
    assert.equal(
      colorful.querySelectorAll(".colorful-spectrum stop").length,
      8,
    );
    assert.ok(!colorful.querySelector(".diamond-sparkles"));
    const ids = [...document.querySelectorAll(".sticker-icon [id]")].map(
      (el) => el.id,
    );
    assert.equal(
      ids.length,
      new Set(ids).size,
      "SVG paint/clip IDs remain unique",
    );
    await navigate("心愿");
    await click("＋ 新增心愿");
    await input("#wish-name", "七彩心愿");
    await input("#need-yellow", 0);
    await input("#need-red", 1);
    await input("#need-orange", 1);
    await input("#need-rainbow", 1);
    await input("#need-colorful", 1);
    await click("保存心愿");
    const card = [...document.querySelectorAll(".wish-card")].find((el) =>
      el.textContent.includes("七彩心愿"),
    );
    await click("兑换心愿", card);
    await click("确认兑换");
    assert.equal(store.bookBalance.value.red, 1);
    assert.equal(store.bookBalance.value.orange, 1);
    assert.equal(store.bookBalance.value.rainbow, 1);
    assert.equal(store.bookBalance.value.colorful, 1);
    const grey = document.querySelector(
      '.star-slot.redeemed svg[aria-label="钻石星"]',
    );
    assert.ok(grey);
    assert.ok(!grey.classList.contains("is-diamond"));
    assert.ok(
      !grey.querySelector(".diamond-halo"),
      "redeemed stars do not glow",
    );
    assert.ok(!grey.querySelector(".diamond-sparkles"));
    assert.ok(!grey.querySelector(".diamond-confetti"));
    assert.ok(
      !document.querySelector(
        '.star-slot.redeemed svg[aria-label="彩色星"] .colorful-spectrum',
      ),
    );
    await navigate("规则");
    await click("＋ 新增规则");
    await input("#rule-name", "彩色星规则");
    await click("彩色星", document.querySelector("[role=dialog]"));
    await click("保存规则");
    assert.equal(store.state.value.rules.at(-1).type, "colorful");
    await navigate("日志");
    assert.ok(
      document.querySelector(".filters").textContent.includes("钻石星"),
    );
    assert.ok(
      document.querySelector(".filters").textContent.includes("红色星"),
    );
    await navigate("统计");
    const types = document.querySelectorAll(".filters select")[1];
    assert.ok(types.textContent.includes("橙色星"));
    types.value = "colorful";
    types.dispatchEvent(new win.Event("change", { bubbles: true }));
    await tick();
    assert.equal(document.querySelector(".metric-grid b").textContent, "2");
    await navigate("奖状");
    await input("#cert-type", "colorful");
    assert.ok(
      document.querySelector("#cert-type").textContent.includes("钻石星"),
    );
    assert.ok(document.querySelector("iframe").srcdoc.includes("彩色星"));
    await store.initialize();
    await tick();
    assert.equal(store.bookBalance.value.red, 1);
    assert.equal(store.bookBalance.value.orange, 1);
    assert.equal(store.bookBalance.value.rainbow, 1);
    assert.equal(store.bookBalance.value.colorful, 1);
  } finally {
    await restore();
  }
});
for (const oldVersion of [2, 3]) {
  test(`v${oldVersion} cloud migration protects old stars and keeps a versioned backup`, async () => {
    const local = JSON.parse(JSON.stringify(store.state.value));
    const old = defaultState();
    old.schemaVersion = oldVersion;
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
    disk.delete(`wish-book:test-account:backup-v${oldVersion}`);
    localStorage.removeItem("wish-book:test-account:journal");
    await store.setStorageMode("cloud");
    assert.equal(store.state.value.schemaVersion, 4);
    assert.equal(cloud.schemaVersion, 4);
    assert.deepEqual(
      disk.get(`wish-book:test-account:backup-v${oldVersion}`),
      old,
    );
    assert.equal(store.bookBalance.value.rainbow, 1);
    assert.equal(store.bookBalance.value.colorful, 0);
    assert.equal(store.state.value.history.length, 1);
    assert.equal(store.state.value.history[0].id, "old-event");
    await store.initialize();
    assert.equal(store.state.value.history.length, 1);
    await store.setStorageMode("local");
    assert.deepEqual(JSON.parse(JSON.stringify(store.state.value)), local);
  });
}
test("child editor previews a captured photo, never starts a microphone, and releases the camera on cancel", async (t) => {
  await store.setStorageMode("local");
  await navigate("存折");
  await click("孩子设置");
  document.querySelector('button[title="编辑"]').click();
  await tick();
  const stream = new win.MediaStream();
  let stopped = 0,
    requested = null,
    denied = false,
    deferCamera = false,
    finishCamera;
  stream.getTracks = () => [
    {
      stop() {
        stopped++;
      },
    },
  ];
  Object.defineProperty(win.navigator, "mediaDevices", {
    configurable: true,
    value: {
      async getUserMedia(options) {
        requested = options;
        if (denied)
          throw new DOMException("Permission denied", "NotAllowedError");
        if (deferCamera)
          return new Promise((resolve) => {
            finishCamera = resolve;
          });
        return stream;
      },
    },
  });
  t.mock.method(win.HTMLCanvasElement.prototype, "getContext", () => ({
    fillRect() {},
    drawImage() {},
  }));
  t.mock.method(win.HTMLCanvasElement.prototype, "toDataURL", () => avatarJpeg);
  const before = store.activeChild.value.avatarPhoto;
  try {
    await click("摄像头拍摄");
    assert.equal(requested.audio, false);
    const video = document.querySelector(".avatar-camera video");
    assert.ok(video);
    Object.defineProperty(video, "videoWidth", { value: 640 });
    Object.defineProperty(video, "videoHeight", { value: 480 });
    video.dispatchEvent(new win.Event("loadeddata"));
    await tick();
    await click("拍照");
    assert.equal(stopped, 1);
    assert.equal(
      document.querySelector(".avatar-preview img")?.getAttribute("src"),
      avatarJpeg,
    );
    assert.equal(
      store.activeChild.value.avatarPhoto,
      before,
      "preview is not saved yet",
    );
    await click("摄像头拍摄");
    await click("取消");
    assert.equal(stopped, 2);
    assert.equal(store.activeChild.value.avatarPhoto, before);
    document.querySelector('button[title="编辑"]').click();
    await tick();
    denied = true;
    await click("摄像头拍摄");
    assert.match(
      document.querySelector(".avatar-editor [role=alert]").textContent,
      /摄像头权限/,
    );
    assert.equal(
      Boolean(document.querySelector(".avatar-camera video")),
      false,
    );
    denied = false;
    deferCamera = true;
    await click("摄像头拍摄");
    await click("取消");
    finishCamera(stream);
    await tick();
    assert.equal(
      stopped,
      3,
      "a camera permission response after cancel must still stop the stream",
    );
  } finally {
    delete win.navigator.mediaDevices;
    await navigate("存折");
  }
});
test("child editor previews a selected file and saves only after confirmation", async (t) => {
  await store.setStorageMode("local");
  const restore = await freshLocalFixture();
  const priorImage = globalThis.Image;
  let decoded = 0;
  globalThis.Image = class {
    naturalWidth = 800;
    naturalHeight = 600;
    async decode() {
      decoded++;
    }
  };
  t.mock.method(URL, "createObjectURL", () => "blob:avatar-test");
  t.mock.method(URL, "revokeObjectURL", () => {});
  t.mock.method(win.HTMLCanvasElement.prototype, "getContext", () => ({
    fillRect() {},
    drawImage() {},
  }));
  t.mock.method(win.HTMLCanvasElement.prototype, "toDataURL", () => avatarJpeg);
  try {
    await navigate("存折");
    await click("孩子设置");
    document.querySelector('button[title="编辑"]').click();
    await tick();
    const picker = document.querySelector('input[type="file"]');
    let selected = false;
    picker.addEventListener("click", () => {
      selected = true;
    });
    await click("上传图片");
    assert.equal(selected, true);
    const select = async (bytes, name) => {
      Object.defineProperty(picker, "files", {
        configurable: true,
        value: [new File([bytes], name)],
      });
      picker.dispatchEvent(new win.Event("change", { bubbles: true }));
      await new Promise((resolve) => setImmediate(resolve));
      await tick();
    };
    await select("<svg />", "invalid.svg");
    assert.match(
      document.querySelector(".avatar-editor [role=alert]").textContent,
      /JPG、PNG 或 WebP/,
    );
    assert.equal(decoded, 0);
    await select(Uint8Array.of(255, 216, 255, 217), "fixture.jpg");
    assert.equal(decoded, 1);
    assert.equal(
      document.querySelector(".avatar-preview img")?.getAttribute("src"),
      avatarJpeg,
    );
    assert.equal(store.activeChild.value.avatarPhoto, undefined);
    await click("保存");
    for (
      let i = 0;
      i < 100 && !document.querySelector(".kid-avatar img");
      i++
    ) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      await tick();
    }
    assert.deepEqual(store.activeChild.value.avatarPhoto, {
      kind: "attachment",
      id: [...dataRows.values()].find(
        (r) => r.data.attachment?.id === attachmentId,
      ).id,
    });
    assert.equal(
      document.querySelector(".kid-avatar img")?.getAttribute("src"),
      attachmentUrl,
    );
  } finally {
    if (priorImage) globalThis.Image = priorImage;
    else delete globalThis.Image;
    await restore();
    await navigate("存折");
  }
});
test("local child photo stays offline, survives reload and can be replaced by a preset", async () => {
  await store.setStorageMode("local");
  const child = store.activeChild.value;
  const authBefore = authCalls;
  avatarUploadAttempts = [];
  await store.saveChildProfile({ id: child.id, name: child.name }, avatarJpeg);
  await tick();
  assert.deepEqual(store.activeChild.value.avatarPhoto, {
    kind: "attachment",
    id: [...dataRows.values()].find(
      (r) => r.data.attachment?.id === attachmentId,
    ).id,
  });
  await store.initialize();
  await navigate("存折");
  assert.equal(
    document.querySelector(".page-head .avatar img")?.getAttribute("src"),
    attachmentUrl,
  );
  assert.equal(authCalls, authBefore);
  assert.deepEqual(avatarUploadAttempts, []);
  await store.saveChildProfile(
    { id: child.id, name: child.name, avatar: "av-anan" },
    null,
  );
  await tick();
  assert.equal(store.activeChild.value.avatarPhoto, undefined);
  assert.equal(store.activeChild.value.avatar, "av-anan");
});
test("inner-page avatar opens a large preview; cover avatar stays a child switcher", async () => {
  await navigate("存折");
  const avatar = document.querySelector(
    ".book-page .page-head .avatar .child-avatar-image",
  );
  assert.ok(avatar, "book-page avatar exists");
  assert.equal(avatar.getAttribute("role"), "button");
  avatar.click();
  await tick();
  const lightbox = document.querySelector(".avatar-lightbox");
  assert.ok(lightbox, "avatar lightbox opens");
  assert.ok(lightbox.querySelector("img, svg"), "preview shows the artwork");
  assert.equal(
    lightbox.querySelector("img")?.getAttribute("src"),
    document
      .querySelector(".book-page .page-head .avatar img")
      ?.getAttribute("src"),
  );
  const esc = new win.Event("keydown", { bubbles: true });
  Object.defineProperty(esc, "key", { value: "Escape" });
  win.dispatchEvent(esc);
  await tick();
  assert.equal(document.querySelector(".avatar-lightbox"), null, "Esc closes");

  avatar.click();
  await tick();
  document.querySelector(".avatar-lightbox")?.click();
  await tick();
  assert.equal(
    document.querySelector(".avatar-lightbox"),
    null,
    "backdrop closes",
  );

  await click("‹ 封面");
  const coverAvatar = document.querySelector(
    ".cover-page .child-tab .child-avatar-image",
  );
  assert.ok(coverAvatar, "cover avatar exists");
  coverAvatar.click();
  await tick();
  assert.equal(
    document.querySelector(".avatar-lightbox"),
    null,
    "cover avatar does not zoom (click switches child)",
  );
});
test("cloud photo uploads with token refresh and writes only a host-upload URL to the book", async () => {
  await store.setStorageMode("cloud");
  const child = store.activeChild.value;
  avatarUploadAttempts = [];
  avatarUploadUnauthorized = true;
  await store.saveChildProfile({ id: child.id, name: child.name }, avatarJpeg);
  await tick();
  assert.deepEqual(avatarUploadAttempts, ["test-token", "test-token"]);
  assert.deepEqual(cloud.children[0].avatarPhoto, {
    kind: "cloud",
    url: cloudAvatarUrl,
  });
  assert.doesNotMatch(JSON.stringify(cloud), /data:image/);
  await store.initialize();
  await navigate("存折");
  assert.equal(
    document.querySelector(".page-head .avatar img")?.getAttribute("src"),
    cloudAvatarUrl,
  );
  avatarUploadRejected = true;
  try {
    await assert.rejects(
      store.saveChildProfile({ id: child.id, name: "未保存" }, avatarJpeg),
      /头像上传失败/,
    );
    assert.equal(store.activeChild.value.name, child.name);
  } finally {
    avatarUploadRejected = false;
  }
  const attempts = avatarUploadAttempts.length;
  avatarUploadUnauthorized = changeAccountOnUnauthorized = true;
  try {
    await assert.rejects(
      store.saveChildProfile({ id: child.id, name: child.name }, avatarJpeg),
      /账号已改变/,
    );
    assert.equal(
      avatarUploadAttempts.length,
      attempts + 1,
      "never retry upload against another account",
    );
    await assert.rejects(
      store.saveChildProfile({ id: child.id, name: child.name }, avatarJpeg),
      /账号已改变/,
    );
    assert.equal(
      avatarUploadAttempts.length,
      attempts + 1,
      "check account before the first upload as well",
    );
    assert.ok(avatarUploadAttempts.every((token) => token === "test-token"));
  } finally {
    alternateAccount = changeAccountOnUnauthorized = false;
  }
  await store.setStorageMode("local");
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

test("local rule edits go to one unified record with no legacy data or cloud write", async () => {
  await store.setStorageMode("local");
  const old = store.state.value.rules[0];
  const start = dataWrites.length;
  assert.equal(store.upsertRule({ ...old, count: old.count + 1 }), true);
  await tick();
  assert.deepEqual(
    dataWrites
      .slice(start)
      .filter((r) => r.id !== "legacy-import-v1")
      .map((r) => [r.type, r.data.kind]),
    [["wishbook.record.v1", "rule"]],
  );
  assert.equal(disk.has("wish-book:local"), false);
});

test("failed local redemption does not announce a completed redemption", async () => {
  await store.setStorageMode("local");
  const restore = await freshLocalFixture();
  try {
    store.reward(store.currentTarget(), {
      type: "yellow",
      count: 30,
      note: "可兑换",
    });
    await tick();
    await navigate("心愿");
    const wish = store.state.value.wishes[0];
    const card = [...document.querySelectorAll(".wish")].find((e) =>
      e.textContent.includes(wish.name),
    );
    await click("兑换心愿", card || document);
    hostFailure = true;
    await click("确认兑换");
    assert.equal(store.saveStatus.value.state, "error");
    assert.doesNotMatch(document.body.textContent, /已兑换，使用/);
  } finally {
    hostFailure = false;
    await store.initialize();
    await restore();
  }
});

test("local mode can reload unified records from the menu after a host sync", async () => {
  await store.setStorageMode("local");
  const restore = await freshLocalFixture();
  try {
    const rule = store.state.value.rules[0];
    const id = `base:rule:i-${rule.id}`;
    dataRows.set(`wishbook.record.v1:${id}`, {
      type: "wishbook.record.v1",
      id,
      revision: 1,
      deleted: false,
      data: {
        v: 1,
        epoch: "base",
        kind: "rule",
        value: { ...rule, count: 8 },
        order: 0,
      },
    });
    const marker = "legacy-import-v1";
    dataRows.set(`wishbook.record.v1:${marker}`, {
      type: "wishbook.record.v1",
      id: marker,
      revision: 1,
      deleted: false,
      data: { v: 1, epoch: "base", kind: "import", count: 0 },
    });
    const before = dataWrites.length;
    await click("重新读取本机存档", await openMenu());
    assert.equal(store.state.value.rules[0].count, 8);
    assert.equal(dataWrites.length, before);
  } finally {
    await restore();
  }
});
