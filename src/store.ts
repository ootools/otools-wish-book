import { computed, ref } from "vue";
import {
  ApiError,
  loadCloudData,
  saveCloudData,
  uploadCloudAvatar,
} from "./api";
import { normalizeAvatar } from "./avatars";
import {
  loadLocal,
  requestUserToken,
  saveLocal,
  unifiedData,
  unifiedImages,
  attachmentUrl,
  type LoginRequiredError,
} from "./host";
import {
  UnsupportedSchemaError,
  defaultState,
  normalizeState,
  clampPage,
  availableByType,
  rewardStars,
  deductStars,
  redeemWish,
  removeBookPage,
  removeBookChild,
  cleanRequirements,
  saveRule,
  deleteRule,
  moveRule,
} from "./model.ts";
import { SCHEMA_VERSION, makeId, makePage, makePages } from "./types.ts";
import type {
  BookState,
  AvatarPhoto,
  Child,
  Wish,
  RewardPayload,
  OperationTarget,
  OperationResult,
  RewardRule,
  CertificateConfig,
} from "./types.ts";
import { totalCounts } from "./stickers.ts";
import {
  createPersistence,
  type Pending,
  type SaveStatus,
} from "./persistence.ts";
import { downloadText } from "./export";
import { createBookStorage } from "./book-storage";
import { BookConflict } from "./ledger";
import { createDraftJournal } from "./draft-journal";
export type StorageMode = "local" | "cloud";
export const storageMode = ref<StorageMode>("local");
export const state = ref<BookState>(defaultState());
export const status = ref<"loading" | "ready" | "login" | "error">("loading");
export const lastError = ref("");
export const loginPrompt = ref<{ message: string; detail: string } | null>(
  null,
);
export const saveStatus = ref<SaveStatus>({ state: "saved" });
export const hasBookConflict = ref(false);
export const hasUnmergedBranches = ref(false);
const MODE_KEY = "wish-book:mode",
  LOCAL_KEY = "wish-book:local";
let accessToken = "",
  account = "";
const currentKey = (): string =>
  storageMode.value === "local"
    ? LOCAL_KEY
    : `wish-book:${account || "anonymous"}`;
const snapshot = (): BookState => JSON.parse(JSON.stringify(state.value));
export const activeChild = computed(
  () =>
    state.value.children.find((c) => c.id === state.value.activeId) ||
    state.value.children[0],
);
export const childIndex = computed(() =>
  state.value.children.indexOf(activeChild.value),
);
export const pageIndex = computed(() =>
  clampPage(
    state.value.activePageByChild[activeChild.value.id] || 0,
    activeChild.value.pages.length,
  ),
);
export const activePage = computed(
  () => activeChild.value.pages[pageIndex.value],
);
export const starCount = computed(
  () => activePage.value.slots.filter((s) => s.state !== "empty").length,
);
export const redeemedCount = computed(
  () => activePage.value.slots.filter((s) => s.state === "redeemed").length,
);
export const availableStars = computed(
  () => starCount.value - redeemedCount.value,
);
export const bookBalance = computed(() => availableByType(activeChild.value));
export const starCountOf = (child: Child): number =>
  child.pages.reduce(
    (n, p) => n + p.slots.filter((s) => s.state !== "empty").length,
    0,
  );
export const pageCountOf = (child: Child): number => child.pages.length;
export const bookTotal = computed(() => starCountOf(activeChild.value));
export const currentTarget = (): OperationTarget => ({
  childId: activeChild.value.id,
  pageId: activePage.value.id,
});
const isLoginRequired = (e: unknown): boolean =>
  (e instanceof ApiError && e.expired) ||
  (e as LoginRequiredError)?.reason === "not_logged_in" ||
  /未登录|需要登录|登录已过期|unauthor/i.test(
    e instanceof Error ? e.message : "",
  );
const promptLogin = (e: unknown): void => {
  lastError.value = e instanceof Error ? e.message : String(e);
  status.value = "login";
  loginPrompt.value = {
    message: "请在 OTools 设置中登录后重试。待同步记录会继续保留。",
    detail: lastError.value,
  };
};
export const dismissLoginPrompt = (): void => {
  loginPrompt.value = null;
};
async function cloudWrite(token: string, value: unknown): Promise<void> {
  try {
    try {
      await saveCloudData(token, value);
    } catch (e) {
      if (!(e instanceof ApiError && e.expired)) throw e;
      const result = await requestUserToken();
      if ((result.openid || "") !== account)
        throw new Error(
          "登录账号已改变，原账号的待同步存档已保留，请切换回原账号后重试",
        );
      accessToken = result.token;
      await saveCloudData(result.token, value);
    }
  } catch (error) {
    if (isLoginRequired(error)) promptLogin(error);
    throw error;
  }
}
const persistence = createPersistence({
  write: saveLocal,
  cloud: cloudWrite,
  status: (s) => {
    if (s.key === currentKey()) saveStatus.value = s;
  },
});
function journal(key: string): BookState | null {
  try {
    const raw = localStorage.getItem(`${key}:journal`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
const bookStorage = createBookStorage({
  data: unifiedData,
  images: unifiedImages,
  async legacy() {
    // This is a read-only import. Unlike the old journal reader, corrupt JSON
    // is not treated as an empty book or silently replaced by a stale cache.
    const raw = localStorage.getItem(`${LOCAL_KEY}:journal`);
    if (raw !== null) {
      try {
        const value: unknown = JSON.parse(raw);
        if (value && typeof value === "object") return value;
      } catch {
        /* report without printing the contents */
      }
      throw new Error("旧本机恢复日志损坏，原数据保留，未执行迁移");
    }
    const pending = await loadLocal<Pending<BookState>>(`${LOCAL_KEY}:pending`);
    if (pending?.pending) {
      if (!pending.snapshot)
        throw new Error("旧本机待保存记录无效，原数据保留");
      return pending.snapshot;
    }
    return loadLocal<unknown>(LOCAL_KEY);
  },
  journal: createDraftJournal(() => localStorage, makeId()),
});
const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : "宿主未能保存存折，请重试";
function localFailure(error: unknown): void {
  if (error instanceof BookConflict) hasBookConflict.value = true;
  saveStatus.value = {
    state: "error",
    key: LOCAL_KEY,
    error: errorMessage(error),
  };
}
let localSaving: Promise<void> | null = null;
function saveStaged(): Promise<void> {
  if (!localSaving) {
    saveStatus.value = { state: "saving", key: LOCAL_KEY };
    localSaving = bookStorage
      .save()
      .then(() => {
        saveStatus.value = { state: "saved", key: LOCAL_KEY };
      }, localFailure)
      .finally(() => {
        localSaving = null;
      });
  }
  return localSaving;
}
export function persist(): Promise<void> {
  const value = snapshot(),
    key = currentKey(),
    mode = storageMode.value,
    token = accessToken;
  if (mode === "local") {
    try {
      bookStorage.stage(value);
    } catch (error) {
      localFailure(error);
      return Promise.resolve();
    }
    return saveStaged();
  }
  const raw = JSON.stringify(value);
  // Synchronous recovery journal covers WebView shutdown before the host bridge resolves.
  try {
    localStorage.setItem(`${key}:journal`, raw);
  } catch {
    /* Host write below remains authoritative; its errors surface. */
  }
  return persistence.enqueue({ key, mode, token, snapshot: value }).then(() => {
    if (saveStatus.value.state === "saved")
      try {
        if (localStorage.getItem(`${key}:journal`) === raw)
          localStorage.removeItem(`${key}:journal`);
      } catch {
        /* optional journal */
      }
  });
}
export const flushPersist = async (): Promise<void> => {
  await Promise.all([persistence.flush(), localSaving]);
};
export const retryPersist = (): Promise<void> =>
  hasBookConflict.value ? Promise.resolve() : persist();
export function exportPendingChanges(): void {
  downloadText(
    "心愿存折-未保存修改.json",
    JSON.stringify(
      {
        ...bookStorage.recoveryData(),
        ...(status.value === "ready" ? { preview: snapshot() } : {}),
      },
      null,
      2,
    ),
  );
}
export async function reopenAfterConflict(): Promise<void> {
  if (
    !hasBookConflict.value ||
    !window.confirm(
      "放弃本机尚未保存的修改，重新加载数据库中的存折？建议先导出未保存修改。",
    )
  )
    return;
  await flushPersist();
  bookStorage.discard();
  await initialize();
}
export async function exportBackup(): Promise<void> {
  const backup = snapshot();
  try {
    for (const child of backup.children) {
      if (child.avatarPhoto?.kind !== "attachment") continue;
      const response = await fetch(await attachmentUrl(child.avatarPhoto.id), {
        signal: AbortSignal.timeout(8000),
        credentials: "omit",
      });
      if (!response.ok) throw new Error("头像读取失败");
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (!bytes.length || bytes.length > 96 * 1024)
        throw new Error("头像大小异常");
      const dataUrl = `data:image/jpeg;base64,${btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""))}`;
      const photo = normalizeAvatar({ kind: "local", dataUrl });
      if (!photo) throw new Error("头像格式异常");
      child.avatarPhoto = photo;
    }
    downloadText(
      `心愿存折备份-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(backup, null, 2),
    );
  } catch (error) {
    localFailure(
      new Error(`备份未导出：${errorMessage(error)}。请同步完整后重试。`),
    );
  }
}
async function migrate(value: unknown, key: string): Promise<BookState> {
  const normalized = normalizeState(value);
  if (
    value &&
    typeof value === "object" &&
    (value as BookState).schemaVersion !== SCHEMA_VERSION
  ) {
    const version = Number((value as BookState).schemaVersion);
    const previousVersion =
      Number.isInteger(version) && version >= 2 ? version : 1;
    const backupKey = `${key}:backup-v${previousVersion}`;
    if (!(await loadLocal(backupKey))) await saveLocal(backupKey, value);
    await saveLocal(key, normalized);
  }
  return normalized;
}
async function runInitialize(): Promise<void> {
  status.value = "loading";
  await flushPersist();
  lastError.value = "";
  loginPrompt.value = null;
  hasBookConflict.value = false;
  hasUnmergedBranches.value = false;
  try {
    storageMode.value =
      (await loadLocal<{ mode: string }>(MODE_KEY))?.mode === "cloud"
        ? "cloud"
        : "local";
    if (storageMode.value === "local") {
      accessToken = "";
      account = "";
      state.value = await bookStorage.open();
      hasUnmergedBranches.value = bookStorage.branches().length > 0;
      saveStatus.value = { state: "saved" };
      status.value = "ready";
      return;
    }
    {
      try {
        const auth = await requestUserToken();
        accessToken = auth.token;
        account = auth.openid || "";
      } catch (e) {
        promptLogin(e);
        return;
      }
    }
    const key = currentKey();
    const pending = await loadLocal<Pending<BookState>>(`${key}:pending`);
    const recovered =
      journal(key) || (pending?.pending ? pending.snapshot : null);
    const cached = await loadLocal<BookState>(key);
    if (recovered) {
      state.value = await migrate(recovered, key);
      status.value = "ready";
      await persist();
      return;
    }
    let remoteLoaded = false;
    try {
      let remote: BookState | null;
      try {
        remote = await loadCloudData<BookState>(accessToken);
      } catch (e) {
        if (!(e instanceof ApiError && e.expired)) throw e;
        const auth = await requestUserToken();
        if ((auth.openid || "") !== account)
          throw new Error("登录账号发生变化，请重试");
        accessToken = auth.token;
        remote = await loadCloudData<BookState>(accessToken);
      }
      remoteLoaded = true;
      state.value = remote
        ? await migrate(remote, key)
        : cached
          ? await migrate(cached, key)
          : defaultState();
      status.value = "ready";
      if (!remote || remote.schemaVersion !== SCHEMA_VERSION) await persist();
      else {
        try {
          await saveLocal(key, snapshot());
          saveStatus.value = { state: "saved" };
        } catch (cacheError) {
          // The fetched remote is newer than cached: keep it even if caching fails.
          try {
            localStorage.setItem(`${key}:journal`, JSON.stringify(snapshot()));
          } catch {
            /* Report bridge error below. */
          }
          saveStatus.value = {
            state: "error",
            error: `云端已读取，本机缓存保存失败：${cacheError instanceof Error ? cacheError.message : String(cacheError)}`,
          };
        }
      }
    } catch (e) {
      if (remoteLoaded || e instanceof UnsupportedSchemaError) throw e;
      if (cached) {
        state.value = await migrate(cached, key);
        status.value = "ready";
        saveStatus.value = {
          state: "error",
          error: `云端读取失败，正在使用本机缓存：${e instanceof Error ? e.message : String(e)}`,
        };
      } else if (isLoginRequired(e)) promptLogin(e);
      else throw e;
    }
  } catch (e) {
    lastError.value = errorMessage(e);
    hasBookConflict.value = e instanceof BookConflict;
    status.value = "error";
  }
}
let initializing: Promise<void> | null = null;
export function initialize(): Promise<void> {
  if (!initializing)
    initializing = runInitialize().finally(() => {
      initializing = null;
    });
  return initializing;
}
let switching: Promise<void> | null = null;
export function setStorageMode(next: StorageMode): Promise<void> {
  if (switching) return switching;
  if (next === storageMode.value) return Promise.resolve();
  status.value = "loading";
  switching = (async () => {
    try {
      if (initializing) await initializing;
      status.value = "loading";
      await flushPersist();
      await saveLocal(MODE_KEY, { mode: next });
      storageMode.value = next;
      await initialize();
    } catch (e) {
      lastError.value = e instanceof Error ? e.message : String(e);
      status.value = "error";
    }
  })().finally(() => {
    switching = null;
  });
  return switching;
}
const editable = (): boolean =>
  status.value === "ready" && !switching && !hasBookConflict.value;
export function setActiveChild(id: string): void {
  if (!editable()) return;
  if (state.value.children.some((c) => c.id === id)) {
    state.value.activeId = id;
    void persist();
  }
}
export function setActivePage(index: number): void {
  if (!editable()) return;
  state.value.activePageByChild[activeChild.value.id] = clampPage(
    index,
    activeChild.value.pages.length,
  );
  void persist();
}
export function addPage(): void {
  if (!editable()) return;
  const child = activeChild.value;
  child.pages.push(makePage(child.pages.length));
  state.value.activePageByChild[child.id] = child.pages.length - 1;
  void persist();
}
export function removePage(index: number): void {
  if (!editable()) return;
  const child = activeChild.value;
  if (removeBookPage(state.value, child.id, child.pages[index]?.id))
    void persist();
}
type ChildProfile = Pick<Child, "name"> &
  Partial<Pick<Child, "id" | "birth" | "hobby" | "avatar">>;

async function withAvatarToken<T>(
  run: (token: string) => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  const owner = account;
  const book = state.value;
  const check = () => {
    signal?.throwIfAborted();
    if (
      storageMode.value !== "cloud" ||
      state.value !== book ||
      account !== owner ||
      status.value !== "ready"
    ) {
      throw new Error("存档或账号已改变，请重新打开孩子设置");
    }
  };
  check();
  if (!owner || !accessToken)
    throw new Error(
      "云端头像需要支持插件身份的 OTools 登录，请重新登录或升级宿主",
    );
  // Obtain a current scoped token before an avatar operation, not only after expiration.
  // Otherwise a still-valid token could upload a new photo to a previously signed-in account.
  const token = async () => {
    const auth = await requestUserToken();
    check();
    if (auth.openid !== owner)
      throw new Error("登录账号已改变，请重新打开云端存档");
    accessToken = auth.token;
    return auth.token;
  };
  const first = await token();
  let value: T;
  try {
    value = await run(first);
  } catch (error) {
    if (!(error instanceof ApiError && error.expired)) throw error;
    check();
    value = await run(await token());
  }
  check();
  return value;
}

function writeChildProfile(
  input: ChildProfile,
  photo?: AvatarPhoto | null,
): Promise<void> | undefined {
  if (!editable()) return;
  const existing = state.value.children.find((c) => c.id === input.id);
  const name = input.name.trim() || "孩子";
  const avatar =
    input.avatar === "av-anan"
      ? "av-anan"
      : input.avatar !== undefined
        ? "av-doudou"
        : existing?.avatar || "av-doudou";
  if (existing) {
    existing.name = name;
    existing.birth = input.birth ?? existing.birth;
    existing.hobby = input.hobby ?? existing.hobby;
    existing.avatar = avatar;
    if (photo === null) delete existing.avatarPhoto;
    else if (photo) existing.avatarPhoto = photo;
  } else if (!input.id) {
    const id = makeId();
    state.value.children.push({
      id,
      name,
      birth: input.birth ?? "",
      hobby: input.hobby ?? "",
      avatar,
      ...(photo && { avatarPhoto: photo }),
      pages: makePages(),
    });
    state.value.activeId = id;
    state.value.activePageByChild[id] = 0;
  } else {
    return;
  }
  return persist();
}

export function upsertChild(input: ChildProfile): void {
  void writeChildProfile(input);
}

/** undefined keeps the existing image; null switches back to the selected preset. */
export async function saveChildProfile(
  input: ChildProfile,
  image?: string | null,
  signal?: AbortSignal,
): Promise<void> {
  const book = state.value;
  const key = currentKey();
  const check = () => {
    signal?.throwIfAborted();
    if (
      !editable() ||
      state.value !== book ||
      currentKey() !== key ||
      (input.id && !book.children.some((c) => c.id === input.id))
    ) {
      throw new Error("孩子或存档已改变，请重新编辑");
    }
  };
  check();
  let photo: AvatarPhoto | null | undefined;
  if (typeof image === "string") {
    const valid = normalizeAvatar({ kind: "local", dataUrl: image });
    if (!valid) throw new Error("头像格式无效，请重新选择图片");
    photo =
      storageMode.value === "local"
        ? { kind: "attachment", id: await bookStorage.avatar(image) }
        : {
            kind: "cloud",
            url: await withAvatarToken(
              (token) => uploadCloudAvatar(token, image, signal),
              signal,
            ),
          };
  } else photo = image;
  check();
  await writeChildProfile(input, photo);
  if (storageMode.value === "local" && saveStatus.value.state === "error")
    throw new Error(saveStatus.value.error);
}
export function removeChild(id: string): void {
  if (!editable()) return;
  if (removeBookChild(state.value, id)) void persist();
}
const saveOperation = (result: OperationResult): OperationResult => {
  if (result.ok) void persist();
  return result;
};
export const reward = (
  target: OperationTarget,
  payload: RewardPayload,
): OperationResult =>
  editable()
    ? saveOperation(rewardStars(state.value, target, payload))
    : { ok: false, items: [], error: "正在切换存档，请稍后再试" };
export const deduct = (
  target: OperationTarget,
  payload: RewardPayload,
): OperationResult =>
  editable()
    ? saveOperation(deductStars(state.value, target, payload))
    : { ok: false, items: [], error: "正在切换存档，请稍后再试" };
export const redeem = (
  wishId: string,
  childId = activeChild.value.id,
): OperationResult =>
  editable()
    ? saveOperation(redeemWish(state.value, childId, wishId))
    : { ok: false, items: [], error: "正在切换存档，请稍后再试" };
export function upsertWish(input: Partial<Wish> & { name: string }): boolean {
  if (!editable()) return false;
  const requirements = cleanRequirements(
    input.requirements ?? { yellow: input.cost },
  );
  if (!input.name.trim() || !totalCounts(requirements)) return false;
  const old = state.value.wishes.find((w) => w.id === input.id);
  if (old?.done) return false;
  const wish: Wish = {
    id: input.id || makeId(),
    name: input.name.trim(),
    icon: input.icon || "ic-gift",
    requirements,
    cost: totalCounts(requirements),
    done: false,
  };
  if (old) Object.assign(old, wish);
  else state.value.wishes.push(wish);
  void persist();
  return true;
}
export function removeWish(id: string): void {
  if (!editable()) return;
  state.value.wishes = state.value.wishes.filter((w) => w.id !== id);
  void persist();
}
export function upsertRule(
  input: Omit<RewardRule, "id"> & { id?: string },
): boolean {
  if (!editable()) return false;
  const ok = !!saveRule(state.value, input);
  if (ok) void persist();
  return ok;
}
export function removeRule(id: string): void {
  if (!editable()) return;
  deleteRule(state.value, id);
  void persist();
}
export function reorderRule(id: string, delta: number): void {
  if (!editable()) return;
  moveRule(state.value, id, delta);
  void persist();
}
export function saveCertificate(config: CertificateConfig): void {
  if (!editable()) return;
  state.value.certificate = JSON.parse(JSON.stringify(config));
  state.value.certificateTemplates = {
    ...state.value.certificateTemplates,
    [config.template]: JSON.parse(JSON.stringify(config)),
  };
  void persist();
}
