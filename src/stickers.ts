import type { StickerCounts, StickerType } from "./types.ts";
export const STICKERS: { type: StickerType; label: string; color: string }[] = [
  { type: "yellow", label: "黄色星", color: "#f2b93f" },
  { type: "red", label: "红色星", color: "#ed5265" },
  { type: "orange", label: "橙色星", color: "#ff963e" },
  { type: "purple", label: "紫色星", color: "#ac78df" },
  { type: "blue", label: "蓝色星", color: "#5dace8" },
  { type: "green", label: "绿色星", color: "#61b886" },
  { type: "colorful", label: "彩色星", color: "#e76da1" },
  // Keep the legacy key: existing balances, requirements and history are diamond stars.
  { type: "rainbow", label: "钻石星", color: "#d1b26a" },
];
export const isStickerType = (v: unknown): v is StickerType =>
  STICKERS.some((s) => s.type === v);
export const emptyCounts = (): StickerCounts => ({
  yellow: 0,
  red: 0,
  orange: 0,
  purple: 0,
  blue: 0,
  green: 0,
  colorful: 0,
  rainbow: 0,
});
export const totalCounts = (v: Partial<StickerCounts>): number =>
  STICKERS.reduce((n, s) => n + (v[s.type] || 0), 0);
export const stickerLabel = (type: StickerType): string =>
  STICKERS.find((s) => s.type === type)!.label;
