const PREFIX = "wish-book:unified-draft-v1:";

type Storage = Pick<
  globalThis.Storage,
  "length" | "key" | "getItem" | "setItem" | "removeItem"
>;

/** A window can only clear its own draft or an unchanged copy it explicitly recovered. */
export function createDraftJournal(storage: () => Storage, writer: string) {
  const ownKey = PREFIX + writer;
  let observed = new Map<string, string>();
  function parse(raw: string): unknown {
    try {
      return JSON.parse(raw);
    } catch {
      return { unreadable: raw };
    }
  }
  return {
    get(): unknown {
      const disk = storage();
      const own = disk.getItem(ownKey);
      if (own !== null) return parse(own);
      const candidates = new Map<string, string>();
      for (let i = 0; i < disk.length; i++) {
        const key = disk.key(i);
        if (!key?.startsWith(PREFIX)) continue;
        const raw = disk.getItem(key);
        if (raw !== null) candidates.set(key, raw);
      }
      observed = candidates;
      const distinct = [...new Set(candidates.values())];
      return distinct.length === 0
        ? null
        : distinct.length === 1
          ? parse(distinct[0])
          : { otherDrafts: distinct.map(parse) };
    },
    set(value: unknown): void {
      storage().setItem(ownKey, JSON.stringify(value));
    },
    clear(): void {
      const disk = storage();
      disk.removeItem(ownKey);
      for (const [key, raw] of observed) {
        if (disk.getItem(key) === raw) disk.removeItem(key);
      }
      observed.clear();
    },
  };
}
