import test from "node:test";
import assert from "node:assert/strict";
import { buildBuckets, earnedCount, periodRange } from "../src/statistics.ts";
const event = (action, day, count = 2, type = "yellow") => ({
  action,
  at: day ? new Date(`${day}T12:00:00`).getTime() : null,
  childId: "a",
  counts: { [type]: count },
});
test("daily buckets fill gaps, filter stickers and separate deductions from redemptions", () => {
  const h = [
    event("reward", "2026-11-01", 5),
    event("deduct", "2026-11-01"),
    event("redeem", "2026-11-03"),
    event("reward", "2026-11-02", 8, "blue"),
    event("import", null, 99),
    event("remove-page", "2026-11-02", 20),
  ];
  const rows = buildBuckets(h, {
    childId: "a",
    start: "2026-11-01",
    end: "2026-11-03",
    period: "day",
    type: "yellow",
  });
  assert.deepEqual(
    rows.map((r) => [r.earned, r.deducted, r.redeemed]),
    [
      [5, 2, 0],
      [0, 0, 0],
      [0, 0, 2],
    ],
  );
  assert.equal(earnedCount(h, "a", "2026-11-01", "2026-11-03", "all"), 13);
  assert.equal(earnedCount(h, "other", "2026-11-01", "2026-11-03", "all"), 0);
});
test("weeks begin Monday across year boundary; months are calendar months", () => {
  const h = [
    event("reward", "2026-12-31"),
    event("reward", "2027-01-03"),
    event("reward", "2027-01-04"),
  ];
  assert.deepEqual(
    buildBuckets(h, {
      childId: "a",
      start: "2026-12-28",
      end: "2027-01-10",
      period: "week",
      type: "all",
    }).map((r) => [r.key, r.earned]),
    [
      ["2026-12-28", 4],
      ["2027-01-04", 2],
    ],
  );
  assert.deepEqual(
    buildBuckets(h, {
      childId: "a",
      start: "2026-12-01",
      end: "2027-02-28",
      period: "month",
      type: "all",
    }).map((r) => r.earned),
    [2, 4, 0],
  );
  assert.equal(
    buildBuckets([], {
      childId: "a",
      start: "invalid",
      end: "2027-01-01",
      period: "day",
      type: "all",
    }).length,
    0,
  );
  assert.deepEqual(periodRange("week", 1, new Date(2027, 0, 3)), {
    start: "2026-12-28",
    end: "2027-01-03",
  });
});
