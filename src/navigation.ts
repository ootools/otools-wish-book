import type { InjectionKey, Ref } from "vue";
export type View =
  | "cover"
  | "book"
  | "kids"
  | "wishes"
  | "rules"
  | "history"
  | "statistics"
  | "certificate";
export const navigation = [
  { id: "book", label: "存折" },
  { id: "wishes", label: "心愿" },
  { id: "rules", label: "规则" },
  { id: "history", label: "日志" },
  { id: "statistics", label: "统计" },
  { id: "certificate", label: "奖状" },
] satisfies { id: View; label: string }[];
export const navigationKey: InjectionKey<{
  view: Readonly<Ref<View>>;
  go: (view: View) => void;
}> = Symbol("wish-book-navigation");
