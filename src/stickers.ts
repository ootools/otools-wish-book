import type { StickerCounts, StickerType } from "./types.ts";
export const STICKERS: { type: StickerType; label: string; color: string }[] = [
  { type: "yellow", label: "黄色星", color: "#f2b93f" },
  { type: "purple", label: "紫色星", color: "#ac78df" },
  { type: "blue", label: "蓝色星", color: "#5dace8" },
  { type: "green", label: "绿色星", color: "#61b886" },
  { type: "rainbow", label: "彩虹星", color: "#ec91a6" },
];
export const isStickerType = (v: unknown): v is StickerType =>
  STICKERS.some((s) => s.type === v);
export const emptyCounts = (): StickerCounts => ({
  yellow: 0,
  purple: 0,
  blue: 0,
  green: 0,
  rainbow: 0,
});
export const totalCounts = (v: Partial<StickerCounts>): number =>
  STICKERS.reduce((n, s) => n + (v[s.type] || 0), 0);
export const stickerLabel = (type: StickerType): string =>
  STICKERS.find((s) => s.type === type)!.label;
