import test from "node:test";
import assert from "node:assert/strict";
import {
  createPersistence,
  assertCloudSize,
  recoverSnapshot,
} from "../src/persistence.ts";
test("cloud size checks UTF-8 bytes and never truncates snapshots", () => {
  assert.throws(() => assertCloudSize({ note: "星".repeat(400000) }), /1 MB/);
  assert.doesNotThrow(() => assertCloudSize({ note: "星".repeat(100) }));
  assert.deepEqual(
    recoverSnapshot({ n: 1 }, { snapshot: { n: 2 }, pending: true }),
    { n: 2 },
  );
});
test("failed cloud save preserves durable pending data and retry clears it only after success", async () => {
  const disk = new Map();
  let fail = true;
  const statuses = [];
  const p = createPersistence({
    write: async (k, v) => disk.set(k, structuredClone(v)),
    cloud: async () => {
      if (fail) throw Error("offline");
    },
    status: (s) => statuses.push(s),
  });
  await p.enqueue({
    key: "account-a",
    mode: "cloud",
    snapshot: { n: 1 },
    token: "t",
  });
  assert.equal(disk.get("account-a:pending").pending, true);
  assert.equal(statuses.at(-1).state, "error");
  fail = false;
  await p.enqueue({
    key: "account-a",
    mode: "cloud",
    snapshot: { n: 1 },
    token: "t",
  });
  assert.equal(disk.get("account-a:pending").pending, false);
  assert.equal(statuses.at(-1).state, "saved");
});
test("writes are serialized and capture destination and state before switching accounts", async () => {
  const writes = [];
  let release;
  const gate = new Promise((r) => (release = r));
  const p = createPersistence({
    write: async (k, v) => {
      writes.push([k, structuredClone(v)]);
    },
    cloud: async (token) => {
      if (token === "a") await gate;
    },
    status: () => {},
  });
  const value = { n: 1 };
  const a = p.enqueue({ key: "a", mode: "cloud", snapshot: value, token: "a" });
  value.n = 9;
  const b = p.enqueue({
    key: "local",
    mode: "local",
    snapshot: { n: 2 },
    token: "",
  });
  release();
  await Promise.all([a, b]);
  assert.equal(writes.find(([k]) => k === "a")[1].n, 1);
  assert.equal(writes.at(-1)[0], "local:pending");
  assert.equal(
    writes.findIndex(([k]) => k === "local") >
      writes.findIndex(([k]) => k === "a"),
    true,
  );
});
