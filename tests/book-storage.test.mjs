import test from "node:test";
import assert from "node:assert/strict";
import { defaultBook, seedRows } from "../src/ledger.ts";
import { rewardStars, redeemWish } from "../src/model.ts";
import {
  createBookStorage,
  BOOK_TYPE,
  LOCAL_TYPE,
} from "../src/book-storage.ts";

function fixture() {
  const rows = new Map(),
    journal = new Map();
  let failId, failAfter;
  const calls = [];
  const api = {
    async list({ type }) {
      return {
        items: [...rows.values()]
          .filter((x) => x.type === type)
          .map((x) => structuredClone(x)),
        next: null,
      };
    },
    async get({ type, id }) {
      return structuredClone(rows.get(`${type}:${id}`) ?? null);
    },
    async put(request) {
      const { type, id, data, expectedRevision } = request;
      const previous = await this.get({ type, id });
      if (id === failId) throw new Error("disk offline");
      if ((previous?.revision ?? 0) !== expectedRevision || previous?.deleted)
        throw { code: "conflict" };
      const row = {
        type,
        id,
        revision: expectedRevision + 1,
        deleted: false,
        data,
      };
      rows.set(`${type}:${id}`, structuredClone(row));
      calls.push(structuredClone(request));
      if (id === failAfter) throw new Error("reply lost");
      return row;
    },
  };
  const create = (legacy = async () => null) =>
    createBookStorage({
      data: () => api,
      legacy,
      journal: {
        get: () => journal.get("draft"),
        set: (v) => journal.set("draft", structuredClone(v)),
        clear: () => journal.delete("draft"),
      },
    });
  return {
    api,
    rows,
    calls,
    journal,
    create,
    fail: (id) => {
      failId = id;
    },
    lose: (id) => {
      failAfter = id;
    },
  };
}

test("same-source migration is resumable; it never lets partial imports or another device overwrite the seal", async () => {
  const h = fixture();
  const old = defaultBook();
  old.children[0].name = "Legacy";
  const { createHash } = await import("node:crypto");
  const hash = createHash("sha256")
    .update(JSON.stringify(old))
    .digest("hex")
    .slice(0, 32);
  h.fail(`m-${hash}:seed:000000000004`);
  await assert.rejects(h.create(async () => old).open());
  assert.equal(
    h.calls.some((x) => x.type === BOOK_TYPE && x.data.kind === "seed-page"),
    true,
  );
  await assert.rejects(h.create().open(), /冲突/);
  h.fail(undefined);
  const store = h.create(async () => old);
  const book = await store.open();
  assert.equal(book.children[0].name, "Legacy");
  const seedCount = h.calls.filter(
    (x) => x.type === BOOK_TYPE && x.data.kind.startsWith("seed-"),
  ).length;
  assert.equal(seedCount, 8 + 3);
  const remote = await h
    .create(async () => {
      throw new Error("do not read legacy again");
    })
    .open();
  assert.equal(remote.children[0].name, "Legacy");
});

test("concurrent edit from a stale window cannot overwrite an already saved rule", async () => {
  const h = fixture();
  const a = h.create(),
    b = h.create();
  const first = await a.open(),
    second = await b.open();
  first.rules[0].count = 5;
  a.stage(first);
  await a.save();
  second.rules[0].count = 9;
  b.stage(second);
  await assert.rejects(b.save(), /冲突/);
  assert.equal((await h.create().readCommitted()).rules[0].count, 5);
  assert.ok(h.journal.size);
});

test("retry after lost reply never duplicates records and the UI position only writes local type", async () => {
  const h = fixture();
  const a = h.create();
  const book = await a.open();
  book.rules[0].count = 4;
  a.stage(book);
  const id = a.pending()[0].id;
  h.lose(id);
  await assert.rejects(a.save(), /reply lost/);
  h.lose(undefined);
  const b = h.create();
  const recovered = await b.open();
  assert.equal(recovered.rules[0].count, 4);
  assert.equal(h.calls.filter((x) => x.id === id).length, 1);
  const before = h.calls.length;
  recovered.activePageByChild[recovered.activeId] = 2;
  b.stage(recovered);
  await b.save();
  assert.deepEqual(
    h.calls.slice(before).map((x) => x.type),
    [LOCAL_TYPE],
  );
  assert.equal(
    (await h.create().open()).activePageByChild[recovered.activeId],
    2,
  );
});

test("ledger conflict resolution keeps the chosen prefix writable without replaying the losing tail", async () => {
  const h = fixture(),
    a = h.create(),
    b = h.create();
  const left = await a.open(),
    right = await b.open();
  const reward = (book, n) =>
    rewardStars(
      book,
      { childId: book.activeId, pageId: book.children[0].pages[0].id },
      { type: "yellow", count: n, note: `reward-${n}` },
    );
  reward(left, 1);
  a.stage(left);
  await a.save();
  const winner = a.pending();
  assert.deepEqual(winner, []);
  const first = [...h.rows.entries()].find(([, r]) => r.data.kind === "ledger");
  reward(left, 3);
  a.stage(left);
  await a.save();
  reward(right, 2);
  b.stage(right);
  const rival = b.pending().find((w) => w.data.kind === "ledger");
  assert.equal(rival.id, first[1].id);
  h.rows.set(first[0], { ...first[1], revision: 2, data: rival.data });
  const c = h.create(),
    book = await c.readCommitted();
  assert.deepEqual(
    book.history.map((e) => e.note),
    ["reward-2"],
  );
  h.journal.clear();
  await c.open();
  reward(book, 4);
  c.stage(book);
  await c.save();
  assert.deepEqual(
    (await c.readCommitted()).history.map((e) => e.note),
    ["reward-2", "reward-4"],
  );
});

test("stale redemption cannot overwrite an intervening deletion of the wish", async () => {
  const h = fixture(),
    a = h.create();
  const book = await a.open();
  rewardStars(
    book,
    { childId: book.activeId, pageId: book.children[0].pages[0].id },
    { type: "yellow", count: 30, note: "" },
  );
  a.stage(book);
  await a.save();
  const b = h.create(),
    stale = await b.open();
  const id = stale.wishes[0].id;
  book.wishes.shift();
  a.stage(book);
  await a.save();
  assert.ok(redeemWish(stale, stale.activeId, id).ok);
  b.stage(stale);
  await assert.rejects(b.save(), /冲突/);
  assert.equal(
    (await a.readCommitted()).history.filter((e) => e.action === "redeem")
      .length,
    0,
  );
});

test("the first mutation reserves a single origin before any business data", async () => {
  const h = fixture(),
    a = h.create();
  const book = await a.open();
  book.rules[0].count = 10;
  a.stage(book);
  await a.save();
  assert.equal(h.calls[0].id, "legacy-import-v1");
  assert.equal(h.calls[0].data.epoch, "base");
});

test("cold conflict exports raw durable changes before intentional discard", async () => {
  const h = fixture();
  const old = defaultBook();
  old.children[0].name = "Imported";
  await h.create(async () => old).open();
  const draft = {
    epoch: "base",
    writes: [
      {
        type: BOOK_TYPE,
        id: "base:rule:i-rule-0",
        expectedRevision: 0,
        data: {
          v: 1,
          epoch: "base",
          kind: "rule",
          value: { ...old.rules[0], count: 13 },
          order: 0,
        },
      },
    ],
  };
  h.journal.set("draft", draft);
  const reopened = h.create();
  await assert.rejects(reopened.open(), /冲突/);
  assert.deepEqual(reopened.recoveryData(), { draft, branches: [] });
});

test("separate devices importing the same photo produce identical child rows despite different attachment IDs", async () => {
  const source = defaultBook();
  source.children[0].avatarPhoto = {
    kind: "local",
    dataUrl: "data:image/jpeg;base64,/9j/2Q==",
  };
  async function importOn(id) {
    const h = fixture();
    const images = () => ({
      async importImage() {
        return {
          id,
          name: "avatar.jpg",
          mimeType: "image/jpeg",
          size: 4,
          sha256: "a".repeat(64),
        };
      },
      async getUrl() {
        return "";
      },
    });
    const store = createBookStorage({
      data: () => h.api,
      images,
      legacy: async () => source,
      journal: { get: () => null, set() {}, clear() {} },
    });
    const book = await store.open();
    return {
      photo: book.children[0].avatarPhoto,
      row: h.calls.find(
        (w) => w.data.kind === "seed-entity" && w.data.entity.kind === "child",
      ).data,
    };
  }
  const a = await importOn("aaaa0000-1234-1234-1234-123456789012");
  const b = await importOn("bbbb0000-1234-1234-1234-123456789012");
  assert.deepEqual(a, b);
  assert.match(a.photo.id, /:avatar:/);
});

test("a host sync resolving the predecessor during put cannot clear a detached draft as saved", async () => {
  const h = fixture(),
    a = h.create(),
    b = h.create();
  const left = await a.open(),
    right = await b.open();
  const reward = (book, count) =>
    rewardStars(
      book,
      { childId: book.activeId, pageId: book.children[0].pages[0].id },
      { type: "yellow", count, note: `reward-${count}` },
    );
  reward(right, 2);
  b.stage(right);
  const rival = b.pending().find((w) => w.data.kind === "ledger");
  reward(left, 1);
  a.stage(left);
  await a.save();
  const originalPut = h.api.put.bind(h.api);
  h.api.put = async function (request) {
    if (request.data.kind === "ledger" && request.data.sequence === 2) {
      const key = `${BOOK_TYPE}:${rival.id}`;
      h.rows.set(key, { ...h.rows.get(key), revision: 2, data: rival.data });
    }
    return originalPut(request);
  };
  reward(left, 3);
  a.stage(left);
  await assert.rejects(a.save(), /冲突/);
  assert.equal(h.journal.get("draft").writes[0].data.event.note, "reward-3");
  assert.deepEqual(
    (await h.create().readCommitted()).history.map((e) => e.note),
    ["reward-2"],
  );
});

test("a throwing image import keeps the local avatar and still completes migration", async () => {
  const h = fixture();
  const source = defaultBook();
  const local = { kind: "local", dataUrl: "data:image/jpeg;base64,/9j/2Q==" };
  source.children[0].avatarPhoto = { ...local };
  const images = () => ({
    async importImage() {
      throw new Error("host attachment API unavailable");
    },
    async getUrl() {
      return "";
    },
  });
  const store = createBookStorage({
    data: () => h.api,
    images,
    legacy: async () => source,
    journal: { get: () => null, set() {}, clear() {} },
    avatarImportTimeoutMs: 30,
  });
  const book = await store.open();
  assert.deepEqual(book.children[0].avatarPhoto, local);
  const seeds = h.calls.filter(
    (x) => x.type === BOOK_TYPE && x.data.kind.startsWith("seed-"),
  );
  assert.equal(seeds.length, 8 + 3, "all seeds land despite the failed avatar");
});

test("a hanging image import times out, keeps the local avatar and still completes migration", async () => {
  const h = fixture();
  const source = defaultBook();
  const local = { kind: "local", dataUrl: "data:image/jpeg;base64,/9j/2Q==" };
  source.children[0].avatarPhoto = { ...local };
  const images = () => ({
    async importImage() {
      return new Promise(() => {}); // never settles
    },
    async getUrl() {
      return "";
    },
  });
  const store = createBookStorage({
    data: () => h.api,
    images,
    legacy: async () => source,
    journal: { get: () => null, set() {}, clear() {} },
    avatarImportTimeoutMs: 30,
  });
  const book = await store.open();
  assert.deepEqual(book.children[0].avatarPhoto, local);
  const seeds = h.calls.filter(
    (x) => x.type === BOOK_TYPE && x.data.kind.startsWith("seed-"),
  );
  assert.equal(seeds.length, 8 + 3, "all seeds land despite the hung avatar");
});

test("a half-imported 0.2.0 state (seal + bare avatar row, no seeds) recovers on reopen", async () => {
  const h = fixture();
  const source = defaultBook();
  const local = { kind: "local", dataUrl: "data:image/jpeg;base64,/9j/2Q==" };
  source.children[0].avatarPhoto = { ...local };
  const { createHash } = await import("node:crypto");
  const hash = createHash("sha256")
    .update(JSON.stringify(source))
    .digest("hex")
    .slice(0, 32);
  const epoch = `m-${hash}`;
  // 复刻 0.2.0 卡死时留下的半成品：SEAL(count=8+3) + 一条无 attachment 的
  // 头像占位记录，seed 一条未写。
  const bareAvatarId = `${epoch}:avatar:${"a".repeat(64)}`;
  h.rows.set(`${BOOK_TYPE}:legacy-import-v1`, {
    type: BOOK_TYPE,
    id: "legacy-import-v1",
    revision: 1,
    deleted: false,
    data: { v: 1, epoch, kind: "import", count: 8 + 3 },
  });
  h.rows.set(`${BOOK_TYPE}:${bareAvatarId}`, {
    type: BOOK_TYPE,
    id: bareAvatarId,
    revision: 1,
    deleted: false,
    data: { v: 1, epoch, kind: "avatar" },
  });
  const images = () => ({
    async importImage() {
      return new Promise(() => {});
    },
    async getUrl() {
      return "";
    },
  });
  const store = createBookStorage({
    data: () => h.api,
    images,
    legacy: async () => source,
    journal: { get: () => null, set() {}, clear() {} },
    avatarImportTimeoutMs: 30,
  });
  const book = await store.open();
  assert.deepEqual(book.children[0].avatarPhoto, local);
  const seeds = h.calls.filter(
    (x) => x.type === BOOK_TYPE && x.data.kind.startsWith("seed-"),
  );
  assert.equal(seeds.length, 8 + 3, "reopen fills the missing seeds");
});
