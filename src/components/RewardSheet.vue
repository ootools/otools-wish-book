<script setup lang="ts">
import { computed, ref } from "vue";
import { state } from "../store";
import type { RewardPayload, StickerType, OperationTarget } from "../types";
import { MAX_OPERATION_COUNT } from "../types";
import { planStarOperation, availableByType } from "../model";
import StickerPicker from "./StickerPicker.vue";
import { stickerLabel } from "../stickers";
const props = defineProps<{
  target: OperationTarget;
  mode: "reward" | "deduct";
}>();
const emit = defineEmits<{
  (e: "close"): void;
  (e: "stick", p: RewardPayload): void;
  (e: "deduct", p: RewardPayload): void;
}>();
const type = ref<StickerType>("yellow"),
  count = ref(1),
  note = ref(""),
  ruleId = ref("");
const isDeduct = computed(() => props.mode === "deduct");
const child = computed(() =>
  state.value.children.find((c) => c.id === props.target.childId),
);
const startIndex = computed(
  () => child.value?.pages.findIndex((p) => p.id === props.target.pageId) ?? -1,
);
const page = computed(() => child.value?.pages[startIndex.value]);
const balance = computed(() =>
  child.value ? availableByType(child.value)[type.value] : 0,
);
const plan = computed(() =>
  planStarOperation(
    state.value,
    props.target,
    { type: type.value, count: count.value, note: note.value },
    props.mode,
  ),
);
const quantityInput = ref<HTMLInputElement | null>(null);
const rules = computed(() => state.value.rules.filter((r) => r.enabled));
function applyRule(id: string) {
  ruleId.value = id;
  const r = rules.value.find((item) => item.id === id);
  if (!r) return;
  type.value = r.type;
  count.value = r.count;
  note.value = r.name;
}
function pickCount(n: number) {
  count.value = n;
  quantityInput.value?.focus();
}
function submit() {
  if (!plan.value.ok) return;
  const p = {
    type: type.value,
    count: count.value,
    note: note.value.trim() || (isDeduct.value ? "需要改进" : "棒棒的表现"),
    ruleId: ruleId.value || undefined,
  };
  if (isDeduct.value) emit("deduct", p);
  else emit("stick", p);
}
</script>
<template>
  <div class="sheet-mask" @click.self="emit('close')">
    <section
      class="sheet"
      role="dialog"
      aria-modal="true"
      :aria-label="isDeduct ? '扣除星星' : '奖励星星'"
    >
      <h3>{{ isDeduct ? "扣除星星" : "奖励星星" }}</h3>
      <p class="hint">
        {{ child?.name || "孩子已移除" }} · 第 {{ startIndex + 1 }} 页起 ·
        {{
          isDeduct
            ? `整本${stickerLabel(type)}可用 ${balance} 颗`
            : `当前页剩余 ${page?.slots.filter((s) => s.state === "empty").length || 0} 个空槽`
        }}
      </p>
      <StickerPicker v-model="type" />
      <div v-if="!isDeduct" class="field">
        <label for="reward-rule">预设加星规则</label
        ><select
          id="reward-rule"
          :value="ruleId"
          @change="applyRule(($event.target as HTMLSelectElement).value)"
        >
          <option value="">手动填写</option>
          <option v-for="r in rules" :key="r.id" :value="r.id">
            {{ r.name }} · {{ stickerLabel(r.type) }} × {{ r.count }}
          </option></select
        ><span v-if="!rules.length" class="hint"
          >没有启用的规则，可在「规则」页面管理。</span
        >
      </div>
      <div class="field">
        <label for="reward-count"
          >数量（1–{{ MAX_OPERATION_COUNT }} 颗）</label
        >
        <div class="count-row">
          <input
            id="reward-count"
            ref="quantityInput"
            step="1"
            v-model.number="count"
            type="number"
            min="1"
            :max="MAX_OPERATION_COUNT"
          />
          <div class="count-quick">
            <button
              v-for="n in [1, 3, 5]"
              :key="n"
              class="chip"
              :class="{ active: count === n }"
              :aria-pressed="count === n"
              @click="pickCount(n)"
            >
              {{ n }} 颗
            </button>
          </div>
        </div>
      </div>
      <div class="field">
        <label for="reward-note">原因</label
        ><input
          id="reward-note"
          v-model="note"
          maxlength="100"
          placeholder="记录这次表现"
        />
      </div>
      <section
        v-if="plan.ok"
        class="allocation-preview"
        aria-label="跨页操作预览"
        aria-live="polite"
      >
        <b
          >本次{{ isDeduct ? "扣除" : "奖励" }} {{ count }} 颗 · 涉及
          {{ plan.pages.length }} 页<span v-if="plan.newPageCount">
            · 新增 {{ plan.newPageCount }} 页</span
          ></b
        >
        <p class="hint">
          {{
            isDeduct
              ? "从末页末槽往前只扣所选颜色，已兑换贴纸保留；完成后整本自动往前排齐，不足则整笔不执行。"
              : "从当前页开始，依次使用后续页、前面页；空槽不足才自动加页。"
          }}
        </p>
        <ul>
          <li v-for="p in plan.pages" :key="p.pageIndex">
            {{ p.pageTitle }}：{{ isDeduct ? "扣除" : "增加" }}
            {{ p.slotIndexes.length }} 颗 <small v-if="p.isNew">（新建）</small>
          </li>
        </ul>
      </section>
      <p v-else class="error-text" role="status">{{ plan.error }}</p>
      <div class="sheet-actions">
        <button class="btn secondary" @click="emit('close')">取消</button
        ><button class="btn" :disabled="!plan.ok" @click="submit">
          {{ isDeduct ? "确认扣除" : "贴上星星" }}
        </button>
      </div>
    </section>
  </div>
</template>
