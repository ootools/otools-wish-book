<script setup lang="ts">
import { STICKERS } from "../stickers";
import StickerIcon from "./StickerIcon.vue";
import type { StickerType } from "../types";
defineProps<{ modelValue: StickerType }>();
const emit = defineEmits<{ (e: "update:modelValue", v: StickerType): void }>();
</script>
<template>
  <div class="sticker-picker" role="group" aria-label="贴纸类型">
    <button
      v-for="s in STICKERS"
      :key="s.type"
      class="chip"
      :class="{ active: modelValue === s.type }"
      :aria-pressed="modelValue === s.type"
      @click="emit('update:modelValue', s.type)"
    >
      <StickerIcon :type="s.type" />{{ s.label }}
    </button>
  </div>
</template>
