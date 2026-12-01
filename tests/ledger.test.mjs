import test from "node:test";
import assert from "node:assert/strict";
import { defaultState, redeemWish, rewardStars } from "../src/model.ts";
import { makePage } from "../src/types.ts";
import {
  seedRows,
  projectBook,
  planBookChanges,
  defaultBook,
} from "../src/ledger.ts";
const copy = structuredClone;
const encode = (plan) =>
  plan.writes.map(({ id, data }) => ({
    id,
    data,
    revision: 1,
    deleted: false,
  }));
const append = (rows, plan) => [
  ...new Map([...rows, ...encode(plan)].map((row) => [row.id, row])).values(),
];

test("one rule edit writes one row and rules in old star history remain unchanged", () => {
  const book = defaultBook();
  const rule = book.rules[0];
  rewardStars(
    book,
    { childId: book.activeId, pageId: book.children[0].pages[0].id },
    { type: rule.type, count: 1, note: "read", ruleId: rule.id },
    1,
  );
  const rows = encode({ writes: seedRows(book, "migration") });
  const base = projectBook(rows, "migration");
  const draft = copy(base.book);
  draft.rules[0].count = 5;
  const plan = planBookChanges(base, draft, "migration");
  assert.deepEqual(
    plan.writes.map(({ data }) => data.kind),
    ["rule"],
  );
  assert.equal(plan.writes[0].data.value.count, 5);
  const reloaded = projectBook(append(rows, plan), "migration");
  assert.equal(reloaded.book.rules[0].count, 5);
  assert.equal(reloaded.book.history[0].rule.count, 1);
});

test("a multi-page redemption is one write; a branch tail cannot consume other stars", () => {
  const book = defaultBook();
  const child = book.children[0];
  rewardStars(
    book,
    { childId: child.id, pageId: child.pages[0].id },
    { type: "yellow", count: 36, note: "read" },
    100,
  );
  book.wishes[0].requirements = { yellow: 35 };
  book.wishes[0].cost = 35;
  const rows = encode({ writes: seedRows(book, "migration") });
  const base = projectBook(rows, "migration");
  const a = copy(base.book);
  const b = copy(base.book);
  assert.ok(redeemWish(a, child.id, a.wishes[0].id, 200).ok);
  assert.ok(redeemWish(b, child.id, b.wishes[0].id, 201).ok);
  const first = planBookChanges(base, a, "migration");
  assert.deepEqual(
    first.writes.map(({ data }) => data.kind),
    ["ledger"],
  );
  const branch = planBookChanges(base, b, "migration");
  assert.equal(branch.writes[0].id, first.writes[0].id);
  const branchBase = projectBook(append(rows, branch), "migration");
  const bNext = copy(branchBase.book);
  assert.ok(
    rewardStars(
      bNext,
      { childId: child.id, pageId: bNext.children[0].pages[0].id },
      { type: "yellow", count: 1, note: "branch only" },
      300,
    ).ok,
  );
  const tail = planBookChanges(branchBase, bNext, "migration");
  const loaded = projectBook(append(append(rows, first), tail), "migration");
  assert.equal(loaded.book.wishes[0].done, true);
  assert.equal(
    loaded.book.children[0].pages
      .flatMap((p) => p.slots)
      .filter((s) => s.state === "redeemed").length,
    35,
  );
  assert.equal(
    loaded.book.history.filter((e) => e.action === "redeem").length,
    1,
  );
  assert.equal(
    loaded.book.history.some((e) => e.note === "branch only"),
    false,
  );
  assert.equal(loaded.conflict, false);
  assert.equal(loaded.branches.length, 1);
});

test("independent page changes and legacy imports do not need a book-sized row", () => {
  const book = defaultState();
  book.children[0].pages.push(makePage(3));
  const rows = encode({ writes: seedRows(book, "migration") });
  assert.equal(rows.filter((r) => r.data.kind === "seed-page").length, 4);
  const base = projectBook(rows, "migration");
  assert.deepEqual(base.book.children, book.children);
  const draft = copy(base.book);
  draft.activePageByChild[draft.activeId] = 3;
  assert.deepEqual(planBookChanges(base, draft, "migration").writes, []);
});
