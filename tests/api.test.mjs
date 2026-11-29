import test from "node:test";
import assert from "node:assert/strict";
import { loadCloudData } from "../src/api.ts";
test("malformed remote JSON is never treated as an empty cloud account", async () => {
  globalThis.fetch = async () => ({
    status: 200,
    text: async () =>
      JSON.stringify({ code: 200, data: { value: '{"children": broken' } }),
  });
  await assert.rejects(loadCloudData("test"), /损坏/);
});
