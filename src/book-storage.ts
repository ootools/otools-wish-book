import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { avatarBase64 } from "./avatars.ts";
import { clampPage, normalizeState } from "./model.ts";
import {
  BOOK_TYPE,
  LOCAL_TYPE,
  DEFAULT_EPOCH,
  SEAL,
  conflict,
  copy,
  equal,
  ledgerId,
  seedRows,
  planBookChanges,
  projectBook,
  type AttachmentRef,
  type Row,
  type Write,
  type RecordData,
} from "./ledger.ts";
import type { BookState } from "./types.ts";
export { BOOK_TYPE, LOCAL_TYPE } from "./ledger.ts";
export async function avatarAttachmentId(
  data: DataBridge,
  recordId: string,
): Promise<string> {
  if (!/^(base|m-[a-f0-9]{32}):avatar:[a-f0-9]{64}$/.test(recordId))
    throw new Error("头像记录编号无效");
  const row = asData(await data.get({ type: BOOK_TYPE, id: recordId }));
  if (row?.kind !== "avatar" || !row.attachment)
    throw new Error("头像尚未同步完成");
  return row.attachment.id;
}

type Get = { type: string; id: string };
export interface DataBridge {
  list(input: {
    type: string;
    limit: number;
    cursor?: string;
  }): Promise<{ items: Row[]; next: string | null }>;
  get(input: Get): Promise<Row | null>;
  put(input: Get & { expectedRevision: number; data: unknown }): Promise<Row>;
}
export interface ImageBridge {
  importImage(input: {
    type: string;
    recordId: string;
    name: string;
    mimeType: "image/jpeg";
    dataBase64: string;
  }): Promise<AttachmentRef>;
  getUrl(id: string): Promise<string>;
}
type Position = Pick<BookState, "activeId" | "activePageByChild">;
type Mutation = {
  id: string;
  type: string;
  expectedRevision: number;
  data: unknown;
};
type Draft = { epoch: string; writes: Mutation[] };
interface Recovery {
  get(): unknown;
  set(draft: Draft): void;
  clear(): void;
}
const POS = "position";
const LIMIT = 1_000_000; // headroom for host resource envelope
// 宿主图片附件导入若挂起，不能让单张头像卡死整本迁移。超时后保留原
// local dataUrl：本机模式可直接显示，附件化留到用户下次换头像时再做。
const AVATAR_IMPORT_TIMEOUT_MS = 8000;
const message = (e: unknown) =>
  e && typeof e === "object" && "code" in e ? e.code : undefined;
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("头像导入超时")), ms);
  });
  return Promise.race([promise, deadline]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}
function checkSize(id: string, data: unknown) {
  if (new TextEncoder().encode(JSON.stringify({ id, data })).length > LIMIT)
    throw new Error(
      "单笔记录过大，未裁剪数据。请保留本机原档或导出未保存修改。",
    );
}
function position(book: BookState): Position {
  return copy({
    activeId: book.activeId,
    activePageByChild: book.activePageByChild,
  });
}
function withPosition(book: BookState, value: unknown): BookState {
  const p = value as Partial<Position> | undefined;
  const result = copy(book);
  if (result.children.some((c) => c.id === p?.activeId))
    result.activeId = p!.activeId!;
  result.activePageByChild = Object.fromEntries(
    result.children.map((c) => [
      c.id,
      clampPage(p?.activePageByChild?.[c.id] ?? 0, c.pages.length),
    ]),
  );
  return result;
}
function digest(input: string): string {
  // Installed WebViews can use an origin without SubtleCrypto.
  return bytesToHex(sha256(new TextEncoder().encode(input)));
}
function asData(row: Row | undefined | null): RecordData | undefined {
  return row && !row.deleted ? (row.data as RecordData) : undefined;
}
function decodeSeal(marker: Row | undefined | null) {
  const seal = asData(marker);
  if (!marker) return undefined;
  if (
    !seal ||
    seal.v !== 1 ||
    seal.kind !== "import" ||
    !(seal.epoch === DEFAULT_EPOCH
      ? seal.count === 0
      : /^m-[a-f0-9]{32}$/.test(seal.epoch) &&
        Number.isSafeInteger(seal.count) &&
        seal.count >= 1)
  )
    throw conflict();
  return seal;
}
function readEpoch(rows: Row[]): string {
  const seal = decodeSeal(rows.find((r) => r.id === SEAL));
  if (!seal) {
    if (
      rows.some(
        (r) => r.id !== SEAL && !r.id.startsWith(`${DEFAULT_EPOCH}:avatar:`),
      )
    )
      throw conflict();
    return DEFAULT_EPOCH;
  }
  const count = rows.filter(
    (r) => !r.deleted && r.id.startsWith(`${seal.epoch}:seed:`),
  ).length;
  if (count !== seal.count) throw conflict();
  return seal.epoch;
}
function replayDraft(raw: unknown, epoch: string): Mutation[] {
  if (raw == null) return [];
  const d = raw as Partial<Draft>;
  if (d.epoch !== epoch || !Array.isArray(d.writes) || d.writes.length > 1024)
    throw conflict();
  return copy(
    d.writes.map((w) => {
      if (
        !w ||
        typeof w.id !== "string" ||
        !Number.isSafeInteger(w.expectedRevision) ||
        w.expectedRevision < 0 ||
        !(
          (w.type === LOCAL_TYPE && w.id === POS) ||
          (w.type === BOOK_TYPE &&
            w.id.startsWith(`${epoch}:`) &&
            !w.id.startsWith(`${epoch}:seed:`) &&
            !w.id.startsWith(`${epoch}:avatar:`))
        ) ||
        !w.data ||
        typeof w.data !== "object"
      )
        throw conflict();
      return w;
    }),
  );
}

export function createBookStorage(io: {
  data: () => DataBridge;
  images?: () => ImageBridge;
  legacy: () => Promise<unknown>;
  journal: Recovery;
  /** 头像附件导入超时（毫秒）；默认 8 秒。测试可缩短以免挂起用例久等。 */
  avatarImportTimeoutMs?: number;
}) {
  let epoch = DEFAULT_EPOCH;
  let rows: Row[] = [];
  let pos: Row | null = null;
  let queue: Mutation[] = [];
  let opened = false;
  let queueEpoch: string | null = null;
  let saving: Promise<void> | null = null;
  let journalDirty = false;
  let recovery: unknown = null;
  let branches: Row[] = [];
  function persistJournal() {
    try {
      if (queue.length)
        io.journal.set({ epoch: queueEpoch ?? epoch, writes: copy(queue) });
      else io.journal.clear();
      journalDirty = false;
    } catch {
      journalDirty = true;
    }
  }
  const list = async (): Promise<Row[]> => {
    const api = io.data();
    for (let attempt = 0; ; attempt++) {
      try {
        const all: Row[] = [],
          ids = new Set<string>(),
          cursors = new Set<string>();
        let cursor: string | undefined;
        do {
          const page = await api.list({
            type: BOOK_TYPE,
            limit: 48,
            ...(cursor ? { cursor } : {}),
          });
          for (const r of page.items) {
            if (ids.has(r.id)) throw conflict();
            all.push(r);
            ids.add(r.id);
          }
          cursor = page.next ?? undefined;
          if (cursor && cursors.has(cursor)) throw conflict();
          if (cursor) cursors.add(cursor);
        } while (cursor);
        return all;
      } catch (e) {
        if (
          attempt >= 2 ||
          !["resyncRequired", "invalidCursor"].includes(String(message(e)))
        )
          throw e;
      }
    }
  };
  async function putOnce(w: Mutation) {
    const api = io.data();
    const prior = await api.get({ type: w.type, id: w.id });
    if (prior && !prior.deleted && equal(prior.data, w.data)) return prior;
    if (prior?.deleted || (prior?.revision ?? 0) !== w.expectedRevision)
      throw conflict();
    try {
      return await api.put(w);
    } catch (e) {
      if (message(e) !== "conflict" && message(e) !== "deleted") throw e;
      const final = await api.get({ type: w.type, id: w.id });
      if (final && !final.deleted && equal(final.data, w.data)) return final;
      throw conflict();
    }
  }
  async function prepareAvatar(
    jpeg: string,
    forEpoch: string,
  ): Promise<string> {
    const img = io.images?.();
    if (!img) throw new Error("当前宿主不支持统一图片附件，请升级宿主");
    const base64 = avatarBase64(jpeg);
    const id = `${forEpoch}:avatar:${digest(base64)}`;
    const api = io.data();
    let parent = await api.get({ type: BOOK_TYPE, id });
    const empty: RecordData = { v: 1, epoch: forEpoch, kind: "avatar" };
    if (!parent)
      parent = await putOnce({
        type: BOOK_TYPE,
        id,
        expectedRevision: 0,
        data: empty,
      });
    const data = asData(parent);
    if (!data || data.kind !== "avatar") throw conflict();
    if (data.attachment) return id;
    const attachment = await img.importImage({
      type: BOOK_TYPE,
      recordId: id,
      name: "avatar.jpg",
      mimeType: "image/jpeg",
      dataBase64: base64,
    });
    try {
      await putOnce({
        type: BOOK_TYPE,
        id,
        expectedRevision: parent.revision,
        data: { ...empty, attachment },
      });
      return id;
    } catch (e) {
      const saved = asData(
        await api.get({ type: BOOK_TYPE, id }).catch(() => null),
      );
      if (saved?.kind === "avatar" && saved.attachment) return id;
      throw e;
    }
  }
  async function migrate(source: unknown, existing: Row[]) {
    if (
      !source ||
      typeof source !== "object" ||
      !("children" in source) ||
      !Array.isArray(source.children) ||
      !source.children.length
    )
      throw new Error("旧本机存档格式无法识别，原数据保留，未执行迁移");
    const hash = digest(JSON.stringify(source)).slice(0, 32);
    const importEpoch = `m-${hash}`;
    const prior = existing.find((r) => r.id === SEAL);
    const selected = decodeSeal(prior);
    if (selected && selected.epoch !== importEpoch) throw conflict();
    let seq = 0;
    const legacy = normalizeState(source, () => `legacy-${hash}-${++seq}`);
    // Validate before publishing any part of the import, including photos.
    const initial = seedRows(legacy, importEpoch);
    initial.forEach((w) => checkSize(w.id, w.data));
    // Claim the same record as a first new-book write before importing any
    // seed. The expected seed count is also the read-side completeness gate.
    await putOnce({
      type: BOOK_TYPE,
      id: SEAL,
      expectedRevision: 0,
      data: { v: 1, epoch: importEpoch, kind: "import", count: initial.length },
    });
    for (const child of legacy.children) {
      if (child.avatarPhoto?.kind === "local") {
        const local = child.avatarPhoto;
        try {
          const id = await withTimeout(
            prepareAvatar(local.dataUrl, importEpoch),
            io.avatarImportTimeoutMs ?? AVATAR_IMPORT_TIMEOUT_MS,
          );
          child.avatarPhoto = { kind: "attachment", id };
        } catch {
          // 附件导入失败或挂起：保留旧 local 头像，迁移继续。原 dataUrl
          // 仍在这条 seed 里，本机模式照常显示，不会丢头像。
          child.avatarPhoto = local;
        }
      }
    }
    const seeds = seedRows(legacy, importEpoch);
    if (
      projectBook(
        seeds.map((w) => ({ ...w, revision: 0, deleted: false })),
        importEpoch,
      ).conflict
    )
      throw conflict();
    for (const w of seeds)
      await putOnce({ ...w, type: BOOK_TYPE, expectedRevision: 0 });
    if (!(await io.data().get({ type: LOCAL_TYPE, id: POS })))
      await putOnce({
        type: LOCAL_TYPE,
        id: POS,
        expectedRevision: 0,
        data: position(legacy),
      });
  }
  function project(current: Row[], key: string) {
    const model = projectBook(current, key);
    if (model.conflict) throw conflict();
    return model;
  }
  function applyRow(result: Row, type: string) {
    if (type === LOCAL_TYPE) pos = result;
    else rows = [...rows.filter((r) => r.id !== result.id), result];
  }
  function pendingRows(): Row[] {
    const all = new Map(rows.map((r) => [r.id, r]));
    for (const w of queue)
      if (w.type === BOOK_TYPE)
        all.set(w.id, {
          id: w.id,
          revision: w.expectedRevision + 1,
          deleted: false,
          data: w.data,
        });
    return [...all.values()];
  }
  async function save() {
    if (!saving)
      saving = (async () => {
        while (queue.length) {
          const w = queue[0];
          if (w.type === BOOK_TYPE) {
            const marker = await io.data().get({ type: BOOK_TYPE, id: SEAL });
            if (!marker && epoch === DEFAULT_EPOCH) {
              applyRow(
                await putOnce({
                  type: BOOK_TYPE,
                  id: SEAL,
                  expectedRevision: 0,
                  data: { v: 1, epoch, kind: "import", count: 0 },
                }),
                BOOK_TYPE,
              );
            } else if (decodeSeal(marker)?.epoch !== epoch) throw conflict();
          }
          const d = w.data as Partial<RecordData>;
          if (w.type === BOOK_TYPE && d.kind === "ledger") {
            // Validate against the current chosen prefix, not a stale view.
            // Wish edits share this sequence so deletion/repricing races cannot
            // commit between this read and our create-only ledger CAS.
            const committed = await list();
            if (readEpoch(committed) !== epoch) throw conflict();
            const current = project(committed, epoch);
            const existing = committed.find((r) => r.id === w.id);
            if (
              !(
                existing &&
                !existing.deleted &&
                equal(existing.data, w.data) &&
                !current.branches.some((r) => r.id === w.id)
              ) &&
              (current.sequence + 1 !== d.sequence ||
                current.tip !== d.previous ||
                w.id !== ledgerId(epoch, d.sequence!, d.previous ?? null))
            )
              throw conflict();
          }
          const result = await putOnce(w);
          if (w.type === BOOK_TYPE) {
            // Host conflict resolution is independent of our per-record CAS.
            // Keep the draft if it changed the origin or predecessor while
            // this write was in flight; a detached row is not a saved entry.
            if (d.kind === "ledger") {
              const committed = await list();
              const activeEpoch = readEpoch(committed);
              if (activeEpoch !== epoch) throw conflict();
              const current = project(committed, epoch);
              if (
                !committed.some(
                  (r) => r.id === w.id && !r.deleted && equal(r.data, w.data),
                ) ||
                current.branches.some((r) => r.id === w.id)
              )
                throw conflict();
            } else if (
              decodeSeal(await io.data().get({ type: BOOK_TYPE, id: SEAL }))
                ?.epoch !== epoch
            ) {
              throw conflict();
            }
          }
          applyRow(result, w.type);
          queue.shift();
          persistJournal();
        }
        if (journalDirty) persistJournal();
        if (!queue.length) {
          recovery = null;
          queueEpoch = null;
        }
      })().finally(() => {
        saving = null;
      });
    return saving;
  }
  return {
    async open(): Promise<BookState> {
      opened = false;
      recovery = io.journal.get();
      rows = await list();
      const seal = decodeSeal(rows.find((r) => r.id === SEAL));
      if (
        !seal ||
        (seal.epoch !== DEFAULT_EPOCH &&
          rows.filter(
            (r) => !r.deleted && r.id.startsWith(`${seal.epoch}:seed:`),
          ).length < seal.count)
      ) {
        const old = await io.legacy();
        if (old != null) {
          await migrate(old, rows);
          rows = await list();
        }
      }
      epoch = readEpoch(rows);
      project(rows, epoch);
      pos = await io.data().get({ type: LOCAL_TYPE, id: POS });
      if (queue.length && queueEpoch !== epoch) throw conflict();
      if (!queue.length) {
        queue = replayDraft(recovery, epoch);
        if (queue.length) queueEpoch = epoch;
      }
      if (queue.length) await save();
      const selected = project(rows, epoch);
      branches = [
        ...selected.branches,
        ...rows.filter((r) => r.id !== SEAL && !r.id.startsWith(`${epoch}:`)),
      ];
      const book = withPosition(selected.book, pos?.data);
      opened = true;
      return book;
    },
    flush: async () => {
      if (saving) await saving;
    },
    async readCommitted(): Promise<BookState> {
      const current = await list();
      return withPosition(
        project(current, readEpoch(current)).book,
        (await io.data().get({ type: LOCAL_TYPE, id: POS }))?.data,
      );
    },
    stage(book: BookState) {
      if (!opened) throw new Error("尚未加载统一存折");
      const virtual = pendingRows();
      const previous = project(virtual, epoch);
      const writes = planBookChanges(previous, book, epoch).writes;
      const known = new Map(virtual.map((r) => [r.id, r.revision]));
      const changes: Mutation[] = writes.map((w: Write) => {
        checkSize(w.id, w.data);
        return {
          ...w,
          type: BOOK_TYPE,
          expectedRevision: known.get(w.id) ?? 0,
        };
      });
      const afterPos = position(book);
      const before =
        [...queue].reverse().find((w) => w.type === LOCAL_TYPE) ?? pos;
      if (!equal(before?.data, afterPos)) {
        const r =
          before && "expectedRevision" in before
            ? before.expectedRevision + 1
            : (before?.revision ?? 0);
        const initial = withPosition(previous.book, null);
        if (before || !equal(position(initial), afterPos))
          changes.push({
            type: LOCAL_TYPE,
            id: POS,
            expectedRevision: r,
            data: afterPos,
          });
      }
      if (queue.length + changes.length > 1024)
        throw new Error("待保存修改过多，请先重试保存");
      if (changes.length) {
        queueEpoch = epoch;
        queue.push(...changes);
        persistJournal();
      }
    },
    save,
    pending: () => copy(queue),
    branches: () => copy(branches),
    recoveryData: () => ({
      draft: queue.length
        ? { epoch: queueEpoch ?? epoch, writes: copy(queue) }
        : recovery,
      branches: copy(branches),
    }),
    async avatar(jpeg: string) {
      if (!opened) throw conflict();
      return prepareAvatar(jpeg, epoch);
    },
    discard() {
      if (saving) throw new Error("正在保存");
      queue = [];
      queueEpoch = null;
      recovery = null;
      persistJournal();
    },
  };
}
