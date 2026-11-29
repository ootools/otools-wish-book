import { computed, ref } from "vue";
import { ApiError, loadCloudData, saveCloudData } from "./api";
import {
  loadLocal,
  requestUserToken,
  saveLocal,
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
export type StorageMode = "local" | "cloud";
export const storageMode = ref<StorageMode>("local");
export const state = ref<BookState>(defaultState());
export const status = ref<"loading" | "ready" | "login" | "error">("loading");
export const lastError = ref("");
export const loginPrompt = ref<{ message: string; detail: string } | null>(
  null,
);
export const saveStatus = ref<SaveStatus>({ state: "saved" });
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
export function persist(): Promise<void> {
  const value = snapshot(),
    key = currentKey(),
    mode = storageMode.value,
    token = accessToken;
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
export const flushPersist = (): Promise<void> => persistence.flush();
export const retryPersist = (): Promise<void> => persist();
export const exportBackup = (): void =>
  downloadText(
    `心愿存折备份-${new Date().toISOString().slice(0, 10)}.json`,
    JSON.stringify(state.value, null, 2),
  );
async function migrate(value: unknown, key: string): Promise<BookState> {
  const normalized = normalizeState(value);
  if (
    value &&
    typeof value === "object" &&
    (value as BookState).schemaVersion !== SCHEMA_VERSION
  ) {
    const previousVersion =
      Number((value as BookState).schemaVersion) === 2 ? 2 : 1;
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
  try {
    storageMode.value =
      (await loadLocal<{ mode: string }>(MODE_KEY))?.mode === "cloud"
        ? "cloud"
        : "local";
    if (storageMode.value === "cloud") {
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
    if (storageMode.value === "local") {
      state.value = cached ? await migrate(cached, key) : defaultState();
      status.value = "ready";
      if (!cached) await persist();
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
    lastError.value = e instanceof Error ? e.message : String(e);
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
const editable = (): boolean => status.value === "ready" && !switching;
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
export function upsertChild(input: Partial<Child> & { name: string }): void {
  if (!editable()) return;
  const existing = state.value.children.find((c) => c.id === input.id);
  if (existing) {
    existing.name = input.name.trim() || "孩子";
    existing.birth = input.birth || "";
    existing.hobby = input.hobby || "";
    existing.avatar = input.avatar || existing.avatar;
  } else {
    const id = makeId();
    state.value.children.push({
      id,
      name: input.name.trim() || "孩子",
      birth: input.birth || "",
      hobby: input.hobby || "",
      avatar: input.avatar || "av-doudou",
      pages: makePages(),
    });
    state.value.activeId = id;
    state.value.activePageByChild[id] = 0;
  }
  void persist();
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
