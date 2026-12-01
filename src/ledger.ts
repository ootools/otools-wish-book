import { defaultState } from "./model.ts";
import {
  emptySlots,
  makeId,
  type BookState,
  type Child,
  type BookPage,
  type HistoryEvent,
  type StarSlot,
  type Wish,
  type RewardRule,
  type CertificateConfig,
} from "./types.ts";

export const BOOK_TYPE = "wishbook.record.v1";
export const LOCAL_TYPE = "wishbook.local.v1";
export const DEFAULT_EPOCH = "base";
export const SEAL = "legacy-import-v1";
export const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
function canonical(value: unknown): string | undefined {
  return JSON.stringify(value, (_key, x: unknown) => {
    if (x && typeof x === "object" && !Array.isArray(x)) {
      return Object.fromEntries(
        Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      );
    }
    return x;
  });
}
export const equal = (a: unknown, b: unknown) => canonical(a) === canonical(b);
export class BookConflict extends Error {}
export const conflict = () =>
  new BookConflict(
    "存折有同步冲突或尚未同步完整。请在宿主处理冲突或同步后重新打开；未保存的修改不会覆盖其他设备。",
  );

type ChildRecord = Omit<Child, "pages" | "slots"> & { initialPages?: string[] };
type WishRecord = Omit<Wish, "done" | "doneAt"> & {
  legacyDone?: boolean;
  legacyDoneAt?: number;
};
export type Entity =
  | { kind: "child"; value: ChildRecord }
  | { kind: "wish"; value: WishRecord }
  | { kind: "rule"; value: RewardRule }
  | { kind: "certificate"; value: CertificateConfig & { selected?: boolean } }
  | { kind: "certificate-selection"; value: string };
export type SlotChange = {
  page: string;
  index: number;
  before: StarSlot;
  after: StarSlot;
};
export type Entry = {
  kind: "ledger";
  sequence: number;
  previous: string | null;
  eventId: string;
  child: string;
  added: { id: string; title: string }[];
  removed: string[];
  removedChild: boolean;
  slots: SlotChange[];
  event?: HistoryEvent;
  wishChange?: { id: string; before: Wish | null; after: Wish | null };
};
export type AttachmentRef = {
  id: string;
  name: string;
  mimeType: "image/jpeg";
  size: number;
  sha256: string;
};
type Seed =
  | { kind: "seed-entity"; entity: Entity; order: number }
  | { kind: "seed-page"; child: string; page: BookPage; order: number }
  | { kind: "seed-event"; event: HistoryEvent; order: number };
export type RecordContent =
  | Seed
  | Entry
  | (Entity & { order: number })
  | { kind: "entity-removed"; entity: Entity["kind"]; key: string }
  | { kind: "avatar"; attachment?: AttachmentRef }
  | { kind: "import"; count: number };
export type RecordData = RecordContent & { v: 1; epoch: string };
export type Row = {
  id: string;
  revision: number;
  deleted: boolean;
  data: unknown;
};
export type Write = { id: string; data: RecordData };
export type Model = {
  book: BookState;
  sequence: number;
  tip: string | null;
  conflict: boolean;
  branches: Row[];
  entities: Map<string, Entity & { order: number }>;
};
const row = <T extends RecordContent>(
  epoch: string,
  id: string,
  data: T,
): Write => ({ id, data: { v: 1, epoch, ...data } });
export const fixed = (n: number) => String(n).padStart(12, "0");
// Legacy IDs can contain Unicode or be arbitrarily long. Keep them in the
// payload; only derive a fixed, bounded host key from them.
function key(value: string): string {
  if (/^[\w.-]{1,100}$/.test(value)) return `i-${value}`;
  const encoded = new TextEncoder().encode(value);
  if (encoded.length > 105)
    throw new Error("旧存档包含过长的记录编号，原数据未更改");
  return `u-${Array.from(encoded, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}
const entityKey = (e: Entity): string =>
  e.kind === "certificate-selection"
    ? "selection"
    : e.kind === "certificate"
      ? e.value.template
      : e.value.id;
const entityId = (epoch: string, kind: Entity["kind"], id: string) =>
  `${epoch}:${kind}:${key(id)}`;
export const ledgerId = (
  epoch: string,
  sequence: number,
  previous: string | null,
) =>
  `${epoch}:ledger:${fixed(sequence)}:${previous === null ? "root" : key(previous)}`;
const actualKey = (entity: Entity) => `${entity.kind}:${entityKey(entity)}`;

export function defaultBook(): BookState {
  const book = defaultState();
  book.children[0].pages.forEach((page, i) => {
    page.id = `default-page-${i + 1}`;
  });
  return book;
}
function childValue(child: Child, initialPages?: string[]): ChildRecord {
  const { pages: _pages, slots: _slots, ...profile } = child;
  return { ...profile, ...(initialPages ? { initialPages } : {}) };
}
function wishValue(wish: Wish, legacy = false): WishRecord {
  const { done, doneAt, ...value } = wish;
  return {
    ...value,
    ...(legacy && done
      ? {
          legacyDone: true,
          ...(doneAt !== undefined ? { legacyDoneAt: doneAt } : {}),
        }
      : {}),
  };
}
export function seedRows(book: BookState, epoch: string): Write[] {
  const rows: Write[] = [];
  const push = (e: Seed) =>
    rows.push(row(epoch, `${epoch}:seed:${fixed(rows.length + 1)}`, e));
  const seed = (entity: Entity, order: number) =>
    push({ kind: "seed-entity", entity, order });
  book.children.forEach((child, i) => {
    seed({ kind: "child", value: childValue(child) }, i);
    child.pages.forEach((page, order) =>
      push({ kind: "seed-page", child: child.id, page, order }),
    );
  });
  book.wishes.forEach((wish, i) =>
    seed({ kind: "wish", value: wishValue(wish, true) }, i),
  );
  book.rules.forEach((rule, i) => seed({ kind: "rule", value: rule }, i));
  const certs = {
    ...book.certificateTemplates,
    ...(book.certificate
      ? { [book.certificate.template]: book.certificate }
      : {}),
  };
  Object.values(certs).forEach((value, i) =>
    seed({ kind: "certificate", value }, i),
  );
  if (book.certificate)
    seed(
      { kind: "certificate-selection", value: book.certificate.template },
      0,
    );
  book.history.forEach((event, order) =>
    push({ kind: "seed-event", event, order }),
  );
  return rows;
}
function validRow(data: unknown): data is RecordData {
  return (
    !!data &&
    typeof data === "object" &&
    "v" in data &&
    data.v === 1 &&
    "epoch" in data &&
    typeof data.epoch === "string" &&
    "kind" in data &&
    typeof data.kind === "string"
  );
}
function sorted<T>(rows: { value: T; order: number }[]): T[] {
  return rows.sort((a, b) => a.order - b.order).map((x) => x.value);
}

function apply(book: BookState, e: Entry): boolean {
  if (e.wishChange) {
    const { id, before, after } = e.wishChange;
    const index = book.wishes.findIndex((w) => w.id === id);
    if (
      !id ||
      !equal(book.wishes[index] ?? null, before) ||
      (after && (after.id !== id || after.done)) ||
      e.event ||
      e.slots.length ||
      e.removed.length ||
      e.added.length ||
      e.removedChild
    )
      return false;
    if (after && index < 0) book.wishes.push(copy(after));
    else if (after) book.wishes[index] = copy(after);
    else if (index >= 0) book.wishes.splice(index, 1);
    else return false;
    return true;
  }
  const child = book.children.find((c) => c.id === e.child);
  if (
    !child ||
    !Array.isArray(e.added) ||
    !Array.isArray(e.removed) ||
    !Array.isArray(e.slots)
  )
    return false;
  const pages = new Map(child.pages.map((p) => [p.id, p]));
  for (const p of e.added) {
    if (!p.id || pages.has(p.id)) return false;
    pages.set(p.id, { ...p, slots: emptySlots() });
  }
  if (
    new Set(e.removed).size !== e.removed.length ||
    e.removed.some((id) => !pages.has(id))
  )
    return false;
  const targets = new Set<string>();
  for (const change of e.slots) {
    const position = `${change.page}:${change.index}`;
    const current = pages.get(change.page)?.slots[change.index];
    if (!current || targets.has(position) || !equal(current, change.before))
      return false;
    targets.add(position);
  }
  let wish: Wish | undefined;
  if (e.event?.action === "redeem") {
    if (
      !e.event.wish?.id ||
      !e.slots.length ||
      e.slots.length !== e.event.items.length
    )
      return false;
    wish = book.wishes.find((w) => w.id === e.event?.wish?.id);
    if (
      !wish ||
      wish.done ||
      !equal(wish, e.event.wish) ||
      book.history.some(
        (event) =>
          event.action === "redeem" && event.wish?.id === e.event?.wish?.id,
      )
    )
      return false;
    if (
      e.slots.some(
        (c) =>
          c.before.state !== "star" ||
          c.after.state !== "redeemed" ||
          c.before.stickerId !== c.after.stickerId ||
          c.after.redemptionEventId !== e.eventId,
      )
    )
      return false;
  }
  if (e.event && (e.event.childId !== e.child || e.event.id !== e.eventId))
    return false;
  if (
    e.removedChild ? book.children.length <= 1 : pages.size <= e.removed.length
  )
    return false;
  for (const c of e.slots) pages.get(c.page)!.slots[c.index] = copy(c.after);
  for (const id of e.removed) pages.delete(id);
  if (e.removedChild)
    book.children = book.children.filter((c) => c.id !== e.child);
  else {
    child.pages = [...pages.values()];
    if (e.removed.length)
      child.pages.forEach((p, i) => {
        p.title = `第 ${i + 1} 页`;
      });
  }
  if (e.event) book.history.push(copy(e.event));
  if (wish) {
    wish.done = true;
    wish.doneAt = e.event?.at ?? undefined;
  }
  return true;
}

export function projectBook(rows: Row[], epoch: string): Model {
  const base =
    epoch === DEFAULT_EPOCH
      ? seedRows(defaultBook(), epoch).map((w) => ({
          ...w,
          revision: 0,
          deleted: false,
        }))
      : [];
  const seedPages = new Map<string, { value: BookPage; order: number }[]>();
  const seedEvents: { value: HistoryEvent; order: number }[] = [];
  const entities: Model["entities"] = new Map();
  const overlays: RecordData[] = [];
  const ledger = new Map<string, { data: Entry; row: Row }>();
  let invalid = false;
  for (const r of [...base, ...rows]) {
    if (r.deleted) {
      if (r.id.startsWith(`${epoch}:seed:`)) invalid = true;
      continue;
    }
    if (!validRow(r.data)) {
      invalid = true;
      continue;
    }
    const d = copy(r.data);
    if (d.epoch !== epoch) continue;
    switch (d.kind) {
      case "seed-entity":
        entities.set(actualKey(d.entity), { ...d.entity, order: d.order });
        break;
      case "seed-page": {
        const pages = seedPages.get(d.child) ?? [];
        pages.push({ value: d.page, order: d.order });
        seedPages.set(d.child, pages);
        break;
      }
      case "seed-event":
        seedEvents.push({ value: d.event, order: d.order });
        break;
      case "ledger":
        ledger.set(r.id, { data: d, row: r });
        break;
      case "import":
      case "avatar":
        break;
      default:
        overlays.push(d);
    }
  }
  for (const d of overlays) {
    if (d.kind === "entity-removed") entities.delete(`${d.entity}:${d.key}`);
    else if (
      d.kind === "child" ||
      d.kind === "wish" ||
      d.kind === "rule" ||
      d.kind === "certificate" ||
      d.kind === "certificate-selection"
    )
      entities.set(actualKey(d), {
        kind: d.kind,
        value: d.value,
        order: d.order,
      } as Entity & { order: number });
    else invalid = true;
  }
  const entries = [...entities.values()].sort(
    (a, b) => a.order - b.order || (actualKey(a) < actualKey(b) ? -1 : 1),
  );
  const children: Child[] = [],
    wishes: Wish[] = [],
    rules: RewardRule[] = [];
  const certificates: Record<string, CertificateConfig> = Object.create(null);
  let selected: string | undefined;
  for (const e of entries)
    switch (e.kind) {
      case "child": {
        const { initialPages, ...profile } = copy(e.value);
        const seed = seedPages.get(profile.id);
        const pages = seed
          ? sorted(seed)
          : (initialPages ?? []).map((id, i) => ({
              id,
              title: `第 ${i + 1} 页`,
              slots: emptySlots(),
            }));
        children.push({ ...profile, pages });
        break;
      }
      case "wish": {
        const { legacyDone, legacyDoneAt, ...value } = copy(e.value);
        wishes.push({
          ...value,
          done: !!legacyDone,
          ...(legacyDoneAt !== undefined ? { doneAt: legacyDoneAt } : {}),
        });
        break;
      }
      case "rule":
        rules.push(copy(e.value));
        break;
      case "certificate":
        certificates[e.value.template] = copy(e.value);
        break;
      case "certificate-selection":
        selected = e.value;
        break;
    }
  const book: BookState = {
    schemaVersion: 4,
    children,
    wishes,
    rules,
    history: sorted(seedEvents),
    activeId: children[0]?.id ?? "",
    activePageByChild: {},
    ...(Object.keys(certificates).length
      ? { certificateTemplates: certificates }
      : {}),
    ...(selected && certificates[selected]
      ? { certificate: certificates[selected] }
      : {}),
  };
  let sequence = 0,
    tip: string | null = null;
  while (true) {
    const id = ledgerId(epoch, sequence + 1, tip);
    const next = ledger.get(id);
    if (!next) break;
    const e = next.data;
    if (
      e.sequence !== sequence + 1 ||
      e.previous !== tip ||
      typeof e.eventId !== "string" ||
      !e.eventId ||
      !apply(book, e)
    ) {
      invalid = true;
      break;
    }
    ledger.delete(id);
    sequence = e.sequence;
    tip = e.eventId;
  }
  const branches = [...ledger.values()].map((x) => x.row);
  book.activeId = book.children[0]?.id ?? "";
  book.activePageByChild = Object.fromEntries(
    book.children.map((c) => [c.id, 0]),
  );
  return {
    book,
    sequence,
    tip,
    branches,
    conflict:
      invalid ||
      !book.children.length ||
      book.children.some((c) => !c.pages.length),
    entities,
  };
}

export function planBookChanges(
  base: Model,
  draft: BookState,
  epoch: string,
): { writes: Write[] } {
  if (base.conflict) throw conflict();
  const writes: Write[] = [];
  function update(entity: Entity, order: number) {
    const d = { ...entity, order };
    if (!equal(base.entities.get(actualKey(entity)), d))
      writes.push(
        row(epoch, entityId(epoch, entity.kind, entityKey(entity)), d),
      );
  }
  const previousChildren = new Map(base.book.children.map((c) => [c.id, c]));
  draft.children.forEach((c, order) => {
    const prior = base.entities.get(`child:${c.id}`);
    const initialPages =
      prior?.kind === "child"
        ? prior.value.initialPages
        : c.pages.map((p) => p.id);
    update(
      { kind: "child", value: childValue(c, initialPages) },
      prior?.order ?? order,
    );
  });
  const wishChanges: NonNullable<Entry["wishChange"]>[] = [];
  const priorWishes = new Map(base.book.wishes.map((wish) => [wish.id, wish]));
  for (const wish of draft.wishes) {
    const before = priorWishes.get(wish.id) ?? null;
    if (!equal(before ? wishValue(before) : null, wishValue(wish)))
      wishChanges.push({
        id: wish.id,
        before,
        after: { ...wishValue(wish), done: false },
      });
    priorWishes.delete(wish.id);
  }
  for (const before of priorWishes.values())
    wishChanges.push({ id: before.id, before, after: null });
  const priorRules = new Map(
    base.book.rules.map((r) => [r.id, base.entities.get(`rule:${r.id}`)!]),
  );
  const kept = base.book.rules
    .filter((r) => draft.rules.some((d) => d.id === r.id))
    .map((r) => r.id);
  const nextKept = draft.rules
    .filter((r) => priorRules.has(r.id))
    .map((r) => r.id);
  const reordered = !equal(kept, nextKept);
  const maxOrder = Math.max(
    -1,
    ...[...priorRules.values()].map((r) => r.order),
  );
  draft.rules.forEach((value, i) =>
    update(
      { kind: "rule", value },
      reordered ? i : (priorRules.get(value.id)?.order ?? maxOrder + 1 + i),
    ),
  );
  for (const old of base.book.rules)
    if (!draft.rules.some((r) => r.id === old.id))
      writes.push(
        row(epoch, entityId(epoch, "rule", old.id), {
          kind: "entity-removed",
          entity: "rule",
          key: old.id,
        }),
      );
  const certs = {
    ...draft.certificateTemplates,
    ...(draft.certificate
      ? { [draft.certificate.template]: draft.certificate }
      : {}),
  };
  for (const value of Object.values(certs))
    update(
      { kind: "certificate", value },
      base.entities.get(`certificate:${value.template}`)?.order ?? 0,
    );
  if (draft.certificate)
    update(
      { kind: "certificate-selection", value: draft.certificate.template },
      0,
    );
  if (
    !equal(base.book.history, draft.history.slice(0, base.book.history.length))
  )
    throw conflict();
  const events = draft.history.slice(base.book.history.length);
  if (events.length > 1) throw new Error("请逐笔保存账务变更");
  const event = events[0];
  let entry: Entry | undefined;
  for (const [id, before] of previousChildren) {
    const after = draft.children.find((c) => c.id === id);
    const pages = after?.pages ?? [];
    const oldPages = new Map(before.pages.map((p) => [p.id, p]));
    const added = pages
      .filter((p) => !oldPages.has(p.id))
      .map(({ id, title }) => ({ id, title }));
    const removed = after
      ? before.pages
          .filter((p) => !pages.some((x) => x.id === p.id))
          .map((p) => p.id)
      : [];
    const slots: SlotChange[] = [];
    for (const p of pages)
      p.slots.forEach((slot, index) => {
        const old = oldPages.get(p.id)?.slots[index] ?? { state: "empty" };
        if (!equal(old, slot))
          slots.push({ page: p.id, index, before: old, after: slot });
      });
    const receipt = event?.childId === id ? event : undefined;
    if (added.length || removed.length || !after || slots.length || receipt) {
      if (entry) throw new Error("请逐笔保存账务变更");
      entry = {
        kind: "ledger",
        sequence: base.sequence + 1,
        previous: base.tip,
        eventId: receipt?.id ?? makeId(),
        child: id,
        added,
        removed,
        removedChild: !after,
        slots,
        ...(receipt ? { event: receipt } : {}),
      };
    }
  }
  if (event && !entry) throw conflict();
  if (wishChanges.length) {
    if (entry || wishChanges.length > 1) throw new Error("请逐笔保存心愿变更");
    entry = {
      kind: "ledger",
      sequence: base.sequence + 1,
      previous: base.tip,
      eventId: makeId(),
      child: "",
      added: [],
      removed: [],
      removedChild: false,
      slots: [],
      wishChange: wishChanges[0],
    };
  }
  if (entry) {
    if (!apply(copy(base.book), entry)) throw conflict();
    writes.push(
      row(epoch, ledgerId(epoch, entry.sequence, entry.previous), entry),
    );
  }
  return { writes: copy(writes) };
}
