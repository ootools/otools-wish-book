export type StickerType =
  | "yellow"
  | "red"
  | "orange"
  | "purple"
  | "blue"
  | "green"
  | "colorful"
  | "rainbow";
export type StickerCounts = Record<StickerType, number>;
export type SlotState = "empty" | "star" | "redeemed";
export interface StarSlot {
  state: SlotState;
  type?: StickerType;
  stickerId?: string;
  sourceEventId?: string;
  note?: string;
  at?: number;
  redeemedAt?: number;
  redemptionEventId?: string;
}
export interface BookPage {
  id: string;
  title: string;
  slots: StarSlot[];
}
export type AvatarPhoto =
  | { kind: "local"; dataUrl: string }
  | { kind: "cloud"; url: string }
  | { kind: "attachment"; id: string };
export interface Child {
  id: string;
  name: string;
  birth: string;
  hobby: string;
  avatar: string;
  avatarPhoto?: AvatarPhoto;
  pages: BookPage[];
  slots?: StarSlot[];
}
export interface Wish {
  id: string;
  name: string;
  icon: string;
  cost: number;
  requirements: Partial<StickerCounts>;
  done: boolean;
  doneAt?: number;
}
export interface RewardRule {
  id: string;
  name: string;
  type: StickerType;
  count: number;
  enabled: boolean;
}
export interface StickerItem {
  state?: SlotState;
  stickerId: string;
  sourceEventId: string;
  pageId: string;
  pageTitle: string;
  slotIndex: number;
  type: StickerType;
  note: string;
  at: number | null;
}
export interface HistoryEvent {
  id: string;
  action:
    | "reward"
    | "deduct"
    | "redeem"
    | "import"
    | "remove-page"
    | "remove-child";
  at: number | null;
  childId: string;
  childName: string;
  note: string;
  items: StickerItem[];
  counts: StickerCounts;
  invalidatedCounts?: StickerCounts;
  rule?: RewardRule;
  wish?: Wish;
}
export interface CertificateConfig {
  template: string;
  title: string;
  start: string;
  end: string;
  type: StickerType | "all";
  threshold: number;
  praise: string;
  issuer: string;
  awardDate: string;
}
export interface BookState {
  schemaVersion: typeof SCHEMA_VERSION;
  children: Child[];
  activeId: string;
  activePageByChild: Record<string, number>;
  wishes: Wish[];
  rules: RewardRule[];
  history: HistoryEvent[];
  certificate?: CertificateConfig;
  certificateTemplates?: Record<string, CertificateConfig>;
}
export interface OperationTarget {
  childId: string;
  pageId: string;
}
export interface RewardPayload {
  type: StickerType;
  count: number;
  note: string;
  ruleId?: string;
}
export interface OperationPagePlan {
  pageId: string | null;
  pageIndex: number;
  pageTitle: string;
  slotIndexes: number[];
  isNew: boolean;
}
export interface StarOperationPlan {
  ok: boolean;
  pages: OperationPagePlan[];
  newPageCount: number;
  error?: string;
}
export interface OperationResult {
  ok: boolean;
  items: StickerItem[];
  event?: HistoryEvent;
  error?: string;
}
export interface PluginSession {
  sessionToken: string;
  expireIn: number;
}
export interface PluginProfile {
  openid: string;
  nickname?: string;
  avatar?: string;
  official?: boolean;
}
export const SCHEMA_VERSION = 4;
export const SLOT_COUNT = 32;
export const MAX_OPERATION_COUNT = 999;
export const DEFAULT_PAGE_COUNT = 3;
export const makeId = (): string =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now()}-${Math.random().toString(36).slice(2)}`;
export const emptySlots = (): StarSlot[] =>
  Array.from({ length: SLOT_COUNT }, () => ({ state: "empty" }));
export const makePage = (index: number, slots = emptySlots()): BookPage => ({
  id: makeId(),
  title: `第 ${index + 1} 页`,
  slots,
});
export const makePages = (count = DEFAULT_PAGE_COUNT): BookPage[] =>
  Array.from({ length: Math.max(1, count) }, (_, i) => makePage(i));
