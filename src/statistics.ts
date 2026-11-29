import type { HistoryEvent, StickerType } from "./types.ts";
import { totalCounts } from "./stickers.ts";
export type Period = "day" | "week" | "month";
export const dateKey = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function parseDate(s: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00`);
  return Number.isFinite(d.getTime()) && dateKey(d) === s ? d : null;
}
function floor(d: Date, period: Period): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (period === "week")
    copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7));
  if (period === "month") copy.setDate(1);
  return copy;
}
function advance(d: Date, period: Period, n = 1): void {
  if (period === "month") d.setMonth(d.getMonth() + n);
  else d.setDate(d.getDate() + n * (period === "week" ? 7 : 1));
}
export function periodRange(
  period: Period,
  count: number,
  now = new Date(),
): { start: string; end: string } {
  const end = dateKey(now);
  const start = floor(now, period);
  advance(start, period, -(count - 1));
  return { start: dateKey(start), end };
}
export interface Bucket {
  key: string;
  earned: number;
  deducted: number;
  redeemed: number;
}
export interface StatisticsOptions {
  childId: string;
  start: string;
  end: string;
  period: Period;
  type: StickerType | "all";
}
export function buildBuckets(
  history: HistoryEvent[],
  options: StatisticsOptions,
): Bucket[] {
  const start = parseDate(options.start);
  const end = parseDate(options.end);
  if (!start || !end || start > end) return [];
  const after = new Date(end);
  after.setDate(after.getDate() + 1);
  const buckets = new Map<string, Bucket>();
  const cursor = floor(start, options.period);
  while (cursor < after) {
    if (buckets.size >= 4000) return []; // Bound accidental multi-century day ranges.
    const key = dateKey(cursor);
    buckets.set(key, { key, earned: 0, deducted: 0, redeemed: 0 });
    advance(cursor, options.period);
  }
  for (const event of history) {
    if (
      event.childId !== options.childId ||
      event.at === null ||
      event.at < start.getTime() ||
      event.at >= after.getTime()
    )
      continue;
    const bucket = buckets.get(
      dateKey(floor(new Date(event.at), options.period)),
    );
    if (!bucket) continue;
    const count =
      options.type === "all"
        ? totalCounts(event.counts)
        : event.counts[options.type] || 0;
    if (event.action === "reward") bucket.earned += count;
    if (event.action === "deduct") bucket.deducted += count;
    if (event.action === "redeem") bucket.redeemed += count;
  }
  return [...buckets.values()];
}
export function earnedCount(
  history: HistoryEvent[],
  childId: string,
  start: string,
  end: string,
  type: StickerType | "all",
): number {
  return buildBuckets(history, {
    childId,
    start,
    end,
    type,
    period: "month",
  }).reduce((n, b) => n + b.earned, 0);
}
