<script setup lang="ts">
import { computed } from "vue";
import type { Wish, StickerCounts } from "../types";
import { STICKERS } from "../stickers";
import StickerIcon from "./StickerIcon.vue";
const props = defineProps<{
  wish: Wish;
  available: StickerCounts;
  childName: string;
}>();
const emit = defineEmits<{ (e: "close"): void; (e: "confirm"): void }>();
const ready = computed(
  () =>
    !props.wish.done &&
    STICKERS.every(
      (s) => props.available[s.type] >= (props.wish.requirements[s.type] || 0),
    ),
);
</script>
<template>
  <div class="sheet-mask" @click.self="emit('close')">
    <section class="sheet" role="dialog" aria-label="兑换心愿确认">
      <h3>兑现一个小心愿</h3>
      <p class="hint">
        将从 {{ childName }} 的整本存折末页末槽往前兑换所需颜色，不使用其他孩子的贴纸；兑换后整本自动往前排齐。
      </p>
      <div class="ticket">
        <h4>{{ wish.name }}</h4>
        <div class="requirements">
          <div
            v-for="s in STICKERS.filter((s) => wish.requirements[s.type])"
            :key="s.type"
          >
            <StickerIcon :type="s.type" />{{ s.label }} ×
            {{ wish.requirements[s.type] }}
            <small>可用 {{ available[s.type] }}</small>
          </div>
        </div>
      </div>
      <p class="hint">贴星原因和时间保留，兑换记录可在日志追溯。</p>
      <div class="sheet-actions">
        <button class="btn secondary" @click="emit('close')">取消</button
        ><button class="btn" :disabled="!ready" @click="emit('confirm')">
          确认兑换
        </button>
      </div>
    </section>
  </div>
</template>
