import { normalizeAvatar } from "./avatars.ts";
import {
  SCHEMA_VERSION,
  makeId,
  makePages,
  makePage,
  emptySlots,
  SLOT_COUNT,
  MAX_OPERATION_COUNT,
} from "./types.ts";
import type {
  BookState,
  Child,
  BookPage,
  StarSlot,
  StickerItem,
  HistoryEvent,
  OperationTarget,
  RewardPayload,
  OperationResult,
  StarOperationPlan,
  OperationPagePlan,
  RewardRule,
  StickerCounts,
  Wish,
} from "./types.ts";
import {
  STICKERS,
  emptyCounts,
  isStickerType,
  totalCounts,
} from "./stickers.ts";
export class UnsupportedSchemaError extends Error {}
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const rules = (): RewardRule[] =>
  ["按时睡觉", "自己吃饭", "刷牙", "整理玩具"].map((name, i) => ({
    id: `rule-${i}`,
    name,
    type: "yellow",
    count: 1,
    enabled: true,
  }));
export const defaultState = (): BookState => ({
  schemaVersion: SCHEMA_VERSION,
  children: [
    {
      id: "child-zihan",
      name: "子涵",
      birth: "",
      hobby: "",
      avatar: "av-doudou",
      pages: makePages(),
    },
  ],
  activeId: "child-zihan",
  activePageByChild: { "child-zihan": 0 },
  rules: rules(),
  history: [],
  wishes: [
    ["carousel", "旋转木马", 25],
    ["picnic", "亲子野餐", 15],
    ["gift", "贴纸绘本", 10],
  ].map(([icon, name, cost]) => ({
    id: `wish-${icon}`,
    name: String(name),
    icon: `ic-${icon}`,
    cost: Number(cost),
    requirements: { yellow: Number(cost) },
    done: false,
  })),
});
export const clampPage = (index: number, count: number): number =>
  Math.max(0, Math.min(count - 1, Math.floor(Number(index) || 0)));
const positive = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v > 0;
export function cleanRequirements(value: unknown): Partial<StickerCounts> {
  const result: Partial<StickerCounts> = {};
  if (value && typeof value === "object")
    for (const { type } of STICKERS) {
      const n = (value as Partial<StickerCounts>)[type];
      if (positive(n)) result[type] = n;
    }
  return result;
}
const itemOf = (page: BookPage, slotIndex: number): StickerItem => {
  const s = page.slots[slotIndex];
  return {
    state: s.state,
    stickerId: s.stickerId!,
    sourceEventId: s.sourceEventId!,
    pageId: page.id,
    pageTitle: page.title,
    slotIndex,
    type: s.type || "yellow",
    note: s.note || "",
    at: s.at ?? null,
  };
};
const eventOf = (
  child: Child,
  action: HistoryEvent["action"],
  items: StickerItem[],
  note: string,
  at: number | null,
  id = makeId(),
): HistoryEvent => {
  const counts = emptyCounts();
  items.forEach((i) => counts[i.type]++);
  const invalidatedCounts = emptyCounts();
  if (action === "remove-page" || action === "remove-child")
    items.forEach((i) => {
      if (i.state === "star") invalidatedCounts[i.type]++;
    });
  return {
    id,
    action,
    at,
    childId: child.id,
    childName: child.name,
    items: clone(items),
    counts,
    ...(action === "remove-page" || action === "remove-child"
      ? { invalidatedCounts }
      : {}),
    note,
  };
};
export function normalizeState(value: unknown, nextId = makeId): BookState {
  if (!value || typeof value !== "object") return defaultState();
  const source = value as Partial<BookState>;
  if (Number(source.schemaVersion) > SCHEMA_VERSION)
    throw new UnsupportedSchemaError(
      "存档版本较新，请升级插件后打开，原始数据未覆盖",
    );
  const modern = Number(source.schemaVersion) >= 2;
  const history: HistoryEvent[] =
    modern && Array.isArray(source.history) ? clone(source.history) : [];
  const childIds = new Set<string>();
  const children: Child[] = (
    Array.isArray(source.children) ? source.children : []
  )
    .filter((c) => c && typeof c.id === "string")
    .map((raw) => {
      let id = raw.id || nextId();
      if (childIds.has(id)) id = nextId();
      childIds.add(id);
      const pageIds = new Set<string>();
      const importId = nextId();
      const pages = (
        Array.isArray(raw.pages) && raw.pages.length
          ? raw.pages
          : [{ slots: raw.slots }]
      ).map((p, index) => {
        let pageId =
          p && "id" in p && typeof p.id === "string" && p.id
            ? p.id
            : `page-${index + 1}`;
        if (pageIds.has(pageId)) pageId = nextId();
        pageIds.add(pageId);
        const page = makePage(index);
        page.id = pageId;
        if (p && "title" in p && typeof p.title === "string")
          page.title = p.title;
        page.slots = emptySlots().map((_, i) => {
          const s = p?.slots?.[i];
          if (!s || (s.state !== "star" && s.state !== "redeemed"))
            return { state: "empty" };
          const slot: StarSlot = {
            state: s.state,
            type: isStickerType(s.type) ? s.type : "yellow",
            stickerId: s.stickerId || nextId(),
            sourceEventId: s.sourceEventId || importId,
          };
          if (typeof s.note === "string") slot.note = s.note;
          if (Number.isFinite(s.at)) slot.at = s.at;
          if (Number.isFinite(s.redeemedAt)) slot.redeemedAt = s.redeemedAt;
          if (s.redemptionEventId) slot.redemptionEventId = s.redemptionEventId;
          return slot;
        });
        return page;
      });
      const avatarPhoto = normalizeAvatar(raw.avatarPhoto);
      const child: Child = {
        id,
        name: String(raw.name || "孩子"),
        birth: String(raw.birth || ""),
        hobby: String(raw.hobby || ""),
        avatar: raw.avatar === "av-anan" ? "av-anan" : "av-doudou",
        ...(avatarPhoto && { avatarPhoto }),
        pages,
      };
      if (!modern) {
        const items = pages.flatMap((p) =>
          p.slots.flatMap((s, i) =>
            s.state === "empty" ? [] : [itemOf(p, i)],
          ),
        );
        if (items.length)
          history.push(
            eventOf(
              child,
              "import",
              items,
              "旧版存档导入；此前覆盖或删除的记录无法还原，不计入新增奖励统计",
              null,
              importId,
            ),
          );
      }
      return child;
    });
  if (!children.length) {
    const fallback = defaultState().children[0];
    fallback.pages.forEach((page) => {
      page.id = nextId();
    });
    children.push(fallback);
  }
  const wishes = (Array.isArray(source.wishes) ? source.wishes : [])
    .filter((w) => w && typeof w.id === "string")
    .map((w) => {
      const requirements = cleanRequirements(
        w.requirements ?? {
          yellow: Math.max(1, Math.floor(Number(w.cost) || 1)),
        },
      );
      return {
        ...clone(w),
        name: String(w.name || "心愿礼物"),
        icon: w.icon || "ic-gift",
        requirements,
        cost: totalCounts(requirements),
        done: w.done === true,
      };
    });
  return {
    schemaVersion: SCHEMA_VERSION,
    children,
    activeId: children.some((c) => c.id === source.activeId)
      ? source.activeId!
      : children[0].id,
    activePageByChild: Object.fromEntries(
      children.map((c) => [
        c.id,
        clampPage(source.activePageByChild?.[c.id] ?? 0, c.pages.length),
      ]),
    ),
    wishes,
    rules:
      modern && Array.isArray(source.rules) ? clone(source.rules) : rules(),
    history,
    ...(source.certificateTemplates
      ? { certificateTemplates: clone(source.certificateTemplates) }
      : {}),
    ...(source.certificate ? { certificate: clone(source.certificate) } : {}),
  };
}
export function availableByType(child: Child): StickerCounts {
  const counts = emptyCounts();
  child.pages.forEach((p) =>
    p.slots.forEach((s) => {
      if (s.state === "star") counts[s.type || "yellow"]++;
    }),
  );
  return counts;
}
const fail = (error: string): OperationResult => ({
  ok: false,
  items: [],
  error,
});
export interface SlotPosition {
  pageId: string;
  pageTitle: string;
  pageIndex: number;
  slotIndex: number;
}
/**
 * 整本跨页紧凑：所有非空槽（普通星、已兑换星、各颜色）按页序+槽序前移，
 * 空槽集中到末尾页。移动整个 StarSlot 对象，保留 stickerId/sourceEventId/note/at，
 * 因此日志追溯不受影响。返回按 stickerId 索引的新位置，用于同步回执/动画坐标。
 */
export function compactBook(child: Child): Map<string, SlotPosition> {
  const filled: StarSlot[] = [];
  for (const page of child.pages)
    for (const slot of page.slots)
      if (slot.state !== "empty") filled.push(slot);
  const positions = new Map<string, SlotPosition>();
  let cursor = 0;
  for (let pageIndex = 0; pageIndex < child.pages.length; pageIndex++) {
    const page = child.pages[pageIndex];
    for (let i = 0; i < page.slots.length; i++) {
      if (cursor < filled.length) {
        const slot = filled[cursor++];
        page.slots[i] = slot;
        if (slot.stickerId)
          positions.set(slot.stickerId, {
            pageId: page.id,
            pageTitle: page.title,
            pageIndex,
            slotIndex: i,
          });
      } else {
        page.slots[i] = { state: "empty" };
      }
    }
  }
  return positions;
}
/** 把被挪动星星的回执坐标更新到紧凑后的真实位置；已不在存折上的星保持原位。 */
const relocateItems = (
  items: StickerItem[],
  positions: Map<string, SlotPosition>,
): void => {
  for (const item of items) {
    const pos = item.stickerId ? positions.get(item.stickerId) : undefined;
    if (pos) {
      item.pageId = pos.pageId;
      item.pageTitle = pos.pageTitle;
      item.slotIndex = pos.slotIndex;
    }
  }
};
/** Pure allocation preview, shared by the dialog and atomic commit. */
export function planStarOperation(
  state: BookState,
  target: OperationTarget,
  payload: RewardPayload,
  action: "reward" | "deduct",
): StarOperationPlan {
  const reject = (error: string): StarOperationPlan => ({
    ok: false,
    pages: [],
    newPageCount: 0,
    error,
  });
  const child = state.children.find((c) => c.id === target.childId);
  const start = child?.pages.findIndex((p) => p.id === target.pageId) ?? -1;
  if (!child || start < 0) return reject("孩子或页面已变化，请重新打开");
  if (
    !positive(payload.count) ||
    payload.count > MAX_OPERATION_COUNT ||
    !isStickerType(payload.type)
  )
    return reject(`请选择 1–${MAX_OPERATION_COUNT} 的整数数量及有效贴纸类型`);
  const pages: OperationPagePlan[] = [];
  let remaining = payload.count;
  const allPages = [...child.pages.keys()];
  // 奖励：从当前页起跨页填槽；扣除：严格从后往前（末页末槽 → 首页首槽）。
  const order =
    action === "deduct"
      ? allPages.reverse()
      : allPages.slice(start).concat(allPages.slice(0, start));
  for (const index of order) {
    if (!remaining) break;
    const page = child.pages[index];
    const matched = page.slots.flatMap((slot, i) =>
      (
        action === "reward"
          ? slot.state === "empty"
          : slot.state === "star" && (slot.type || "yellow") === payload.type
      )
        ? [i]
        : [],
    );
    const indexes =
      action === "deduct"
        ? matched.reverse().slice(0, remaining)
        : matched.slice(0, remaining);
    if (indexes.length)
      pages.push({
        pageId: page.id,
        pageIndex: index,
        pageTitle: page.title,
        slotIndexes: indexes,
        isNew: false,
      });
    remaining -= indexes.length;
  }
  if (action === "deduct" && remaining)
    return reject(
      `整本存折所选贴纸不足，可用 ${payload.count - remaining} 颗，还差 ${remaining} 颗；本次不会扣除`,
    );
  let newPageCount = 0;
  while (remaining > 0) {
    const pageIndex = child.pages.length + newPageCount++;
    const count = Math.min(remaining, SLOT_COUNT);
    pages.push({
      pageId: null,
      pageIndex,
      pageTitle: `第 ${pageIndex + 1} 页`,
      slotIndexes: Array.from({ length: count }, (_, i) => i),
      isNew: true,
    });
    remaining -= count;
  }
  return { ok: true, pages, newPageCount };
}
function transact(
  state: BookState,
  target: OperationTarget,
  payload: RewardPayload,
  action: "reward" | "deduct",
  now: number,
): OperationResult {
  const plan = planStarOperation(state, target, payload, action);
  if (!plan.ok) return fail(plan.error!);
  const child = state.children.find((c) => c.id === target.childId)!;
  // Nothing is mutated until the entire request has been validated.
  for (const page of plan.pages)
    if (page.isNew) child.pages.push(makePage(page.pageIndex));
  const id = makeId();
  const items: StickerItem[] = [];
  for (const allocation of plan.pages) {
    const page = child.pages[allocation.pageIndex];
    for (const index of allocation.slotIndexes) {
      if (action === "reward")
        page.slots[index] = {
          state: "star",
          type: payload.type,
          stickerId: makeId(),
          sourceEventId: id,
          note: payload.note,
          at: now,
        };
      items.push(itemOf(page, index));
      if (action === "deduct") page.slots[index] = { state: "empty" };
    }
  }
  // 扣除后整本紧凑，消除中间空洞；被扣星已不在存折上，日志保留其原始坐标。
  if (action === "deduct") compactBook(child);
  const event = eventOf(child, action, items, payload.note, now, id);
  const rule = state.rules.find((r) => r.id === payload.ruleId);
  if (action === "reward" && rule) event.rule = clone(rule);
  state.history.push(event);
  return { ok: true, items, event };
}
export const rewardStars = (
  s: BookState,
  t: OperationTarget,
  p: RewardPayload,
  now = Date.now(),
): OperationResult => transact(s, t, p, "reward", now);
export const deductStars = (
  s: BookState,
  t: OperationTarget,
  p: RewardPayload,
  now = Date.now(),
): OperationResult => transact(s, t, p, "deduct", now);
export function redeemWish(
  state: BookState,
  childId: string,
  wishId: string,
  now = Date.now(),
): OperationResult {
  const child = state.children.find((c) => c.id === childId);
  const wish = state.wishes.find((w) => w.id === wishId);
  if (!child || !wish || wish.done) return fail("心愿不存在或已经兑换");
  const need = cleanRequirements(wish.requirements);
  const available = availableByType(child);
  if (
    !totalCounts(need) ||
    STICKERS.some(({ type }) => available[type] < (need[type] || 0))
  )
    return fail("当前孩子整本存折的指定类型贴纸不足");
  const remaining = { ...need };
  const items: StickerItem[] = [];
  // 兑换扣星也严格从后往前：末页末槽 → 首页首槽，不改动页面原顺序。
  for (const p of [...child.pages].reverse()) {
    for (const i of [...p.slots.keys()].reverse()) {
      const s = p.slots[i];
      const type = s.type || "yellow";
      if (s.state === "star" && (remaining[type] || 0) > 0) {
        items.push(itemOf(p, i));
        remaining[type]!--;
      }
    }
  }
  const event = eventOf(child, "redeem", items, `兑换：${wish.name}`, now);
  event.wish = clone(wish);
  items.forEach((i) => {
    const slot = child.pages.find((p) => p.id === i.pageId)!.slots[i.slotIndex];
    slot.state = "redeemed";
    slot.redeemedAt = now;
    slot.redemptionEventId = event.id;
  });
  wish.done = true;
  wish.doneAt = now;
  state.history.push(event);
  return { ok: true, items, event };
}
export function removeBookPage(
  state: BookState,
  childId: string,
  pageId: string,
  now = Date.now(),
): boolean {
  const child = state.children.find((c) => c.id === childId);
  const index = child?.pages.findIndex((p) => p.id === pageId) ?? -1;
  if (!child || child.pages.length <= 1 || index < 0) return false;
  const page = child.pages[index];
  state.history.push(
    eventOf(
      child,
      "remove-page",
      page.slots.flatMap((s, i) =>
        s.state === "empty" ? [] : [itemOf(page, i)],
      ),
      `删除${page.title}`,
      now,
    ),
  );
  child.pages.splice(index, 1);
  child.pages.forEach((p, i) => {
    p.title = `第 ${i + 1} 页`;
  });
  state.activePageByChild[child.id] = clampPage(
    state.activePageByChild[child.id],
    child.pages.length,
  );
  return true;
}
export function removeBookChild(
  state: BookState,
  id: string,
  now = Date.now(),
): boolean {
  const child = state.children.find((c) => c.id === id);
  if (!child || state.children.length <= 1) return false;
  state.history.push(
    eventOf(
      child,
      "remove-child",
      child.pages.flatMap((p) =>
        p.slots.flatMap((s, i) => (s.state === "empty" ? [] : [itemOf(p, i)])),
      ),
      "删除孩子存折",
      now,
    ),
  );
  state.children = state.children.filter((c) => c.id !== id);
  delete state.activePageByChild[id];
  if (state.activeId === id) state.activeId = state.children[0].id;
  return true;
}
export function saveRule(
  state: BookState,
  input: Omit<RewardRule, "id"> & { id?: string },
): RewardRule | null {
  if (
    !input.name.trim() ||
    !isStickerType(input.type) ||
    !positive(input.count) ||
    input.count > MAX_OPERATION_COUNT
  )
    return null;
  const rule = { ...input, name: input.name.trim(), id: input.id || makeId() };
  const index = state.rules.findIndex((r) => r.id === rule.id);
  if (index < 0) state.rules.push(rule);
  else state.rules[index] = rule;
  return rule;
}
export function deleteRule(state: BookState, id: string): void {
  state.rules = state.rules.filter((r) => r.id !== id);
}
export function moveRule(state: BookState, id: string, delta: number): void {
  const i = state.rules.findIndex((r) => r.id === id);
  const j = i + delta;
  if (i >= 0 && j >= 0 && j < state.rules.length)
    [state.rules[i], state.rules[j]] = [state.rules[j], state.rules[i]];
}
