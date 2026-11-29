import test from "node:test";
import assert from "node:assert/strict";
import { defaultState, normalizeState } from "../src/model.ts";
import { ApiError, uploadCloudAvatar } from "../src/api.ts";

const dataUrl = "data:image/jpeg;base64,/9j/2Q==";
const key = `public/tenant-42/otools/otools-wish-book/${"a".repeat(48)}.jpg`;
const url = `https://cdn.example.com/${key}`;
const legacyUrl = `https://otools-api.lingyun.net/storage/tenant-42/common/wishbook-avatars/${"a".repeat(48)}.jpg`;

test("normalization preserves local JPEGs and valid legacy and driver CDN avatar URLs only", () => {
  for (const photo of [
    { kind: "local", dataUrl },
    { kind: "cloud", url },
    { kind: "cloud", url: legacyUrl },
  ]) {
    const book = defaultState();
    book.children[0].avatarPhoto = photo;
    assert.deepEqual(normalizeState(book).children[0].avatarPhoto, photo);
  }
  for (const avatarPhoto of [
    { kind: "local", dataUrl: "data:image/svg+xml;base64,PHN2Zz4=" },
    { kind: "local", dataUrl: `data:image/jpeg;base64,${"A".repeat(200000)}` },
    ...[
      url.replace("https:", "http:"),
      legacyUrl.replace("otools-api.lingyun.net", "example.com"),
      url.replace("cdn.example.com", "127.0.0.1"),
      url.replace("cdn.example.com", "files.internal"),
      url.replace("cdn.example.com", "user@cdn.example.com"),
      url.replace(".jpg", ".svg"),
      url.replace("otools-wish-book/", "another-plugin/"),
      `${url}?token=nope`,
    ].map((url) => ({ kind: "cloud", url })),
  ]) {
    const book = defaultState();
    book.children[0].avatarPhoto = avatarPhoto;
    assert.equal(normalizeState(book).children[0].avatarPhoto, undefined);
  }
});

test("cloud upload delegates the bytes and scoped accessKey to the host, not a driver URL", async (t) => {
  const requests = [];
  let result = { driver: "oss", key, url };
  const priorWindow = globalThis.window;
  globalThis.window = {
    otools: {
      async uploadFile(request) {
        requests.push(request);
        return result;
      },
    },
  };
  t.after(() => {
    if (priorWindow === undefined) delete globalThis.window;
    else globalThis.window = priorWindow;
  });
  t.mock.method(globalThis, "fetch", () => {
    assert.fail("plugin must not upload through fetch");
  });
  assert.equal(await uploadCloudAvatar("temporary", dataUrl), url);
  assert.deepEqual(requests[0], {
    accessKey: "temporary",
    name: "avatar.jpg",
    mimeType: "image/jpeg",
    dataBase64: "/9j/2Q==",
  });
  result = { ...result, key: key.replace("otools-wish-book", "other-plugin") };
  await assert.rejects(uploadCloudAvatar("temporary", dataUrl), /头像/);
  globalThis.window.otools.uploadFile = async () => {
    throw { code: 401, message: "expired" };
  };
  await assert.rejects(
    uploadCloudAvatar("temporary", dataUrl),
    (error) => error instanceof ApiError && error.expired,
  );
  delete globalThis.window.otools.uploadFile;
  await assert.rejects(uploadCloudAvatar("temporary", dataUrl), /升级宿主/);
});
