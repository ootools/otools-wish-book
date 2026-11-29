<script setup lang="ts">
import AppMenu from "./AppMenu.vue";
import SaveIndicator from "./SaveIndicator.vue";
import { computed, ref, watch } from "vue";
import { state, activeChild } from "../store";
import { STICKERS, totalCounts, stickerLabel } from "../stickers";
import type { HistoryEvent } from "../types";
import { dateKey } from "../statistics";
const props = defineProps<{ stickerId?: string }>();
const emit = defineEmits<{ (e: "back"): void }>();
const childId = ref(activeChild.value.id),
  action = ref(""),
  type = ref(""),
  search = ref(""),
  start = ref(""),
  end = ref(""),
  page = ref(0),
  sticker = ref(props.stickerId || "");
const labels: Record<HistoryEvent["action"], string> = {
  reward: "奖励",
  deduct: "扣除",
  redeem: "兑换",
  import: "旧档导入",
  "remove-page": "删除页面",
  "remove-child": "删除孩子",
};
const children = computed(() => {
  const all = new Map(state.value.children.map((c) => [c.id, c.name]));
  for (const e of state.value.history)
    if (!all.has(e.childId)) all.set(e.childId, `${e.childName}（已删除）`);
  return [...all];
});
const filtered = computed(() =>
  [...state.value.history].reverse().filter((e) => {
    const day = e.at === null ? "" : dateKey(new Date(e.at));
    return (
      (!childId.value || e.childId === childId.value) &&
      (!action.value || e.action === action.value) &&
      (!type.value || e.items.some((i) => i.type === type.value)) &&
      (!sticker.value || e.items.some((i) => i.stickerId === sticker.value)) &&
      (!start.value || (day && day >= start.value)) &&
      (!end.value || (day && day <= end.value)) &&
      (!search.value ||
        [
          e.note,
          e.childName,
          e.rule?.name,
          e.wish?.name,
          ...e.items.map((i) => i.note),
        ]
          .join(" ")
          .includes(search.value))
    );
  }),
);
watch(
  [childId, action, type, search, start, end, sticker],
  () => (page.value = 0),
);
const rows = computed(() =>
  filtered.value.slice(page.value * 20, (page.value + 1) * 20),
);
const time = (at: number | null) =>
  at === null ? "原始时间未知" : new Date(at).toLocaleString("zh-CN");
</script>
<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title-row">
          <h2>星星日志</h2>
          <SaveIndicator />
        </div>
        <div class="sub">保留每次操作及当时的名字、规则与贴纸来源</div>
      </div>
      <div class="header-actions"><AppMenu /></div>
    </div>
    <div class="filters">
      <label
        >孩子<select v-model="childId">
          <option value="">全部孩子</option>
          <option v-for="[id, name] in children" :key="id" :value="id">
            {{ name }}
          </option>
        </select></label
      ><label
        >操作<select v-model="action">
          <option value="">全部操作</option>
          <option v-for="(name, key) in labels" :key="key" :value="key">
            {{ name }}
          </option>
        </select></label
      ><label
        >类型<select v-model="type">
          <option value="">所有贴纸</option>
          <option v-for="s in STICKERS" :key="s.type" :value="s.type">
            {{ s.label }}
          </option>
        </select></label
      ><label>从<input v-model="start" type="date" /></label
      ><label>到<input v-model="end" type="date" /></label
      ><label
        >搜索<input v-model="search" placeholder="原因 / 规则 / 心愿"
      /></label>
    </div>
    <p v-if="sticker" class="hint">
      当前正在追溯一颗贴纸
      <button class="chip" @click="sticker = ''">查看全部日志</button>
    </p>
    <p class="hint">
      旧版未保存的完整历史无法还原；导入记录不计入新增奖励统计。
    </p>
    <div class="scroll-content">
      <article v-for="e in rows" :key="e.id" class="history-card">
        <div class="history-head">
          <b
            >{{ labels[e.action] }} · {{ e.childName }} ·
            {{ totalCounts(e.counts) }} 颗</b
          ><time>{{ time(e.at) }}</time>
        </div>
        <p>{{ e.note }}</p>
        <p v-if="e.invalidatedCounts" class="hint">
          失效的可用贴纸：{{ totalCounts(e.invalidatedCounts) }}
          颗（不计作表现扣分）
        </p>
        <p v-if="e.rule" class="hint">
          当时规则：{{ e.rule.name }} · {{ stickerLabel(e.rule.type) }} ×
          {{ e.rule.count }}
        </p>
        <details>
          <summary>查看 {{ e.items.length }} 颗贴纸的来源及操作编号</summary>
          <p class="trace-id">操作：{{ e.id }}</p>
          <ul class="trace-list">
            <li v-for="i in e.items" :key="i.stickerId">
              <b
                >{{ stickerLabel(i.type) }} · {{ i.pageTitle }} / 槽
                {{ i.slotIndex + 1 }}</b
              ><span>原始原因：{{ i.note || "未填写" }} · {{ time(i.at) }}</span
              ><small
                >页 ID：{{ i.pageId }}<br />贴纸：{{ i.stickerId
                }}<br />来源操作：{{ i.sourceEventId }}</small
              >
            </li>
          </ul>
        </details>
      </article>
      <p v-if="!rows.length" class="empty-message">还没有符合条件的记录。</p>
    </div>
    <div class="bottom-bar">
      <button class="btn secondary" @click="emit('back')">返回存折</button
      ><span>{{ filtered.length }} 条 · 第 {{ page + 1 }} 页</span
      ><button class="chip" :disabled="page === 0" @click="page--">
        上一页</button
      ><button
        class="chip"
        :disabled="(page + 1) * 20 >= filtered.length"
        @click="page++"
      >
        下一页
      </button>
    </div>
  </div>
</template>
