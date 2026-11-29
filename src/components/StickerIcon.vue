<script setup lang="ts">
import { computed, useId } from "vue";
import { STICKERS, stickerLabel } from "../stickers";
import type { StickerType } from "../types";
const props = withDefaults(
  defineProps<{ type?: StickerType; grey?: boolean }>(),
  { type: "yellow", grey: false },
);
const id = useId();
const fill = computed(() =>
  props.grey
    ? "#b7b5bd"
    : props.type === "rainbow"
      ? `url(#${id})`
      : STICKERS.find((s) => s.type === props.type)!.color,
);
</script>
<template>
  <svg
    class="sticker-icon"
    viewBox="0 0 48 48"
    role="img"
    :aria-label="stickerLabel(type)"
  >
    <defs>
      <linearGradient :id="id" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="#ff798a" />
        <stop offset=".3" stop-color="#f6ca5b" />
        <stop offset=".55" stop-color="#74ce91" />
        <stop offset=".78" stop-color="#6cb9f1" />
        <stop offset="1" stop-color="#b579df" />
      </linearGradient>
    </defs>
    <path
      d="M24 3 30.6 16.6 45.6 18.8 34.8 29.4 37.3 44.3 24 37.3 10.7 44.3 13.2 29.4 2.4 18.8 17.4 16.6Z"
      :fill="fill"
      stroke="#7c573c"
      stroke-opacity=".3"
      stroke-width="1.5"
    />
    <path d="m24 7 4.5 10-9 .8Z" fill="#fff" opacity=".4" />
  </svg>
</template>
