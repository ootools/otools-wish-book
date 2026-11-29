<script setup lang="ts">
import { computed, ref } from "vue";
import { state } from "../store";
import type {
  RewardPayload,
  StickerType,
  RewardRule,
  StickerCounts,
} from "../types";
import StickerPicker from "./StickerPicker.vue";
import { stickerLabel } from "../stickers";
const props = defineProps<{
  childName: string;
  pageNumber: number;
  remaining: number;
  available: StickerCounts;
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
  ruleId = ref(""),
  search = ref("");
const isDeduct = computed(() => props.mode === "deduct");
const limit = computed(() =>
  isDeduct.value ? props.available[type.value] : props.remaining,
);
const rules = computed(() =>
  state.value.rules.filter((r) => r.enabled && r.name.includes(search.value)),
);
function apply(r: RewardRule) {
  type.value = r.type;
  count.value = r.count;
  note.value = r.name;
  ruleId.value = r.id;
}
function submit() {
  if (
    !Number.isInteger(count.value) ||
    count.value < 1 ||
    count.value > limit.value
  )
    return;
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
        {{ childName }} · 第 {{ pageNumber }} 页 ·
        {{
          isDeduct
            ? `${stickerLabel(type)}可用 ${limit} 颗`
            : `剩余 ${remaining} 个空槽`
        }}
      </p>
      <StickerPicker v-model="type" />
      <div v-if="!isDeduct" class="field">
        <label>预设加星规则</label
        ><input
          v-model="search"
          placeholder="搜索规则"
          aria-label="搜索加星规则"
        />
        <div class="chips rule-choices">
          <button
            v-for="r in rules"
            :key="r.id"
            class="chip"
            :class="{ active: ruleId === r.id }"
            @click="apply(r)"
          >
            {{ r.name }} · {{ stickerLabel(r.type) }} × {{ r.count }}</button
          ><span v-if="!rules.length" class="hint"
            >没有匹配的启用规则，可在「规则」页面管理。</span
          >
        </div>
      </div>
      <div class="field">
        <label for="reward-count">数量</label
        ><input
          id="reward-count"
          v-model.number="count"
          type="number"
          min="1"
          :max="limit"
        />
        <div class="chips">
          <button
            v-for="n in [1, 3, 5]"
            :key="n"
            class="chip"
            @click="count = n"
          >
            {{ n }} 颗
          </button>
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
      <p v-if="count > limit" class="error-text">
        {{ isDeduct ? "所选类型的贴纸不足" : "当前页空槽不足，请加页" }}
      </p>
      <div class="sheet-actions">
        <button class="btn secondary" @click="emit('close')">取消</button
        ><button
          class="btn"
          :disabled="!Number.isInteger(count) || count < 1 || count > limit"
          @click="submit"
        >
          {{ isDeduct ? "确认扣除" : "贴上星星" }}
        </button>
      </div>
    </section>
  </div>
</template>
