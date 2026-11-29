import {
  makeId,
  makePages,
  makePage,
  emptySlots,
  SLOT_COUNT,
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
  schemaVersion: 2,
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
export function normalizeState(value: unknown): BookState {
  if (!value || typeof value !== "object") return defaultState();
  const source = value as Partial<BookState>;
  if (Number(source.schemaVersion) > 2)
    throw new UnsupportedSchemaError(
      "存档版本较新，请升级插件后打开，原始数据未覆盖",
    );
  const modern = source.schemaVersion === 2;
  const history: HistoryEvent[] =
    modern && Array.isArray(source.history) ? clone(source.history) : [];
  const childIds = new Set<string>();
  const children: Child[] = (
    Array.isArray(source.children) ? source.children : []
  )
    .filter((c) => c && typeof c.id === "string")
    .map((raw) => {
      let id = raw.id || makeId();
      if (childIds.has(id)) id = makeId();
      childIds.add(id);
      const pageIds = new Set<string>();
      const importId = makeId();
      const pages = (
        Array.isArray(raw.pages) && raw.pages.length
          ? raw.pages
          : [{ slots: raw.slots }]
      ).map((p, index) => {
        let pageId =
          p && "id" in p && typeof p.id === "string" && p.id
            ? p.id
            : `page-${index + 1}`;
        if (pageIds.has(pageId)) pageId = makeId();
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
            stickerId: s.stickerId || makeId(),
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
      const child: Child = {
        id,
        name: String(raw.name || "孩子"),
        birth: String(raw.birth || ""),
        hobby: String(raw.hobby || ""),
        avatar: raw.avatar === "av-anan" ? "av-anan" : "av-doudou",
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
  if (!children.length) children.push(...defaultState().children);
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
    schemaVersion: 2,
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
function transact(
  state: BookState,
  target: OperationTarget,
  payload: RewardPayload,
  action: "reward" | "deduct",
  now: number,
): OperationResult {
  const child = state.children.find((c) => c.id === target.childId);
  const page = child?.pages.find((p) => p.id === target.pageId);
  if (!child || !page) return fail("孩子或页面已变化，请重新打开");
  if (
    !positive(payload.count) ||
    payload.count > SLOT_COUNT ||
    !isStickerType(payload.type)
  )
    return fail("请选择有效的贴纸类型和整数数量");
  const indexes = page.slots
    .flatMap((s, i) =>
      (
        action === "reward"
          ? s.state === "empty"
          : s.state === "star" && (s.type || "yellow") === payload.type
      )
        ? [i]
        : [],
    )
    .slice(0, payload.count);
  if (indexes.length !== payload.count)
    return fail(
      action === "reward" ? "当前页空槽不足，请新增一页" : "当前页这种贴纸不足",
    );
  const id = makeId();
  if (action === "reward")
    indexes.forEach((i) => {
      page.slots[i] = {
        state: "star",
        type: payload.type,
        stickerId: makeId(),
        sourceEventId: id,
        note: payload.note,
        at: now,
      };
    });
  const items = indexes.map((i) => itemOf(page, i));
  const event = eventOf(child, action, items, payload.note, now, id);
  const rule = state.rules.find((r) => r.id === payload.ruleId);
  if (action === "reward" && rule) event.rule = clone(rule);
  if (action === "deduct")
    indexes.forEach((i) => {
      page.slots[i] = { state: "empty" };
    });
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
  for (const p of child.pages)
    p.slots.forEach((s, i) => {
      const type = s.type || "yellow";
      if (s.state === "star" && (remaining[type] || 0) > 0) {
        items.push(itemOf(p, i));
        remaining[type]!--;
      }
    });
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
    input.count > SLOT_COUNT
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
