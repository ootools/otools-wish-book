<script setup lang="ts">
import { computed, useId } from "vue";
import { STICKERS, stickerLabel } from "../stickers";
import type { StickerType } from "../types";
const props = withDefaults(
  defineProps<{ type?: StickerType; grey?: boolean }>(),
  { type: "yellow", grey: false },
);
const id = useId();
// Keep the persisted rainbow key so existing stars, wishes and history keep their identity.
const isCool = computed(() => props.type === "rainbow" && !props.grey);
const star =
  "M24 3 30.6 16.6 45.6 18.8 34.8 29.4 37.3 44.3 24 37.3 10.7 44.3 13.2 29.4 2.4 18.8 17.4 16.6Z";
const fill = computed(() =>
  props.grey
    ? "#b7b5bd"
    : props.type === "rainbow"
      ? `url(#${id}-gem)`
      : STICKERS.find((s) => s.type === props.type)!.color,
);
</script>
<template>
  <svg
    class="sticker-icon"
    :class="{ 'is-cool': isCool }"
    viewBox="0 0 48 48"
    role="img"
    :aria-label="stickerLabel(type)"
  >
    <defs v-if="isCool">
      <linearGradient :id="`${id}-gem`" x1="0" y1="0" x2=".85" y2="1">
        <stop stop-color="#fff8b9" />
        <stop offset=".23" stop-color="#ffb7e4" />
        <stop offset=".49" stop-color="#ad8aff" />
        <stop offset=".74" stop-color="#67dcff" />
        <stop offset="1" stop-color="#d5ffe1" />
      </linearGradient>
      <radialGradient :id="`${id}-halo`">
        <stop offset=".32" stop-color="#fce5ff" stop-opacity=".9" />
        <stop offset=".64" stop-color="#bd90ff" stop-opacity=".42" />
        <stop offset=".83" stop-color="#70e7ff" stop-opacity=".3" />
        <stop offset="1" stop-color="#d7c1ff" stop-opacity="0" />
      </radialGradient>
      <linearGradient :id="`${id}-edge`" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="#ffffff" />
        <stop offset=".45" stop-color="#ffedb1" />
        <stop offset="1" stop-color="#e3faff" />
      </linearGradient>
      <linearGradient :id="`${id}-shine`">
        <stop stop-color="white" stop-opacity="0" />
        <stop offset=".5" stop-color="white" stop-opacity=".9" />
        <stop offset="1" stop-color="white" stop-opacity="0" />
      </linearGradient>
      <clipPath :id="`${id}-clip`"><path :d="star" /></clipPath>
    </defs>
    <g v-if="isCool" class="cool-halo" aria-hidden="true">
      <circle cx="24" cy="24" r="24" :fill="`url(#${id}-halo)`" />
      <ellipse
        cx="24"
        cy="25"
        rx="22"
        ry="13"
        transform="rotate(-28 24 25)"
        fill="none"
        stroke="#b2a0f1"
        stroke-width=".55"
        stroke-dasharray="13 6 3 10"
        opacity=".5"
      />
    </g>
    <g :transform="isCool ? 'translate(3.36 3.36) scale(.86)' : undefined">
      <path
        :d="star"
        :fill="fill"
        :stroke="isCool ? '#9873cc' : '#7c573c'"
        :stroke-opacity="isCool ? 0.7 : 0.3"
        :stroke-width="isCool ? 2.4 : 1.5"
        stroke-linejoin="round"
      />
      <g v-if="isCool" aria-hidden="true">
        <path d="M24 3 24 25 17.4 16.6Z" fill="#fff" opacity=".7" />
        <path d="M24 3 30.6 16.6 24 25Z" fill="#fff1dc" opacity=".3" />
        <path d="M24 25 30.6 16.6 45.6 18.8Z" fill="#fff" opacity=".45" />
        <path d="M24 25 34.8 29.4 37.3 44.3Z" fill="#5878dd" opacity=".3" />
        <path d="M24 25 37.3 44.3 24 37.3Z" fill="#efffff" opacity=".55" />
        <path d="M24 25 24 37.3 10.7 44.3Z" fill="#6653cb" opacity=".28" />
        <path d="M24 25 13.2 29.4 2.4 18.8Z" fill="#fff" opacity=".4" />
        <path
          :d="star"
          fill="none"
          :stroke="`url(#${id}-edge)`"
          stroke-width="1.1"
          stroke-linejoin="round"
        />
        <g :clip-path="`url(#${id}-clip)`">
          <g class="cool-sheen">
            <path d="M-26 -5H-11L17 53H2Z" :fill="`url(#${id}-shine)`" />
          </g>
        </g>
        <path
          d="m21 19 1.2 3.8L26 24l-3.8 1.2L21 29l-1.2-3.8L16 24l3.8-1.2Z"
          fill="#fff"
          opacity=".85"
        />
      </g>
      <path v-else d="m24 7 4.5 10-9 .8Z" fill="#fff" opacity=".4" />
    </g>
    <g v-if="isCool" class="cool-sparkles" aria-hidden="true">
      <path
        class="cool-sparkle sparkle-one"
        d="m39 4 1.4 4.1L44.5 9l-4.1 1.4L39 15l-1.3-4.6L33.5 9l4.2-.9Z"
        fill="#fff9dd"
        stroke="#d8b7ef"
        stroke-width=".65"
      />
      <path
        class="cool-sparkle sparkle-two"
        d="m7 12 .9 2.7 2.8.8-2.8.9L7 19l-.9-2.6-2.8-.9 2.8-.8Z"
        fill="#fff"
        stroke="#e2a6d7"
        stroke-width=".55"
      />
      <path
        class="cool-sparkle sparkle-three"
        d="m42 32 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z"
        fill="#efffff"
        stroke="#8bcee7"
        stroke-width=".55"
      />
      <circle cx="12" cy="4" r="1" fill="#d3b4ff" />
      <circle cx="6" cy="34" r=".8" fill="#8bdcf3" />
    </g>
  </svg>
</template>
<style scoped>
.is-cool {
  overflow: visible;
}
.cool-halo {
  animation: cool-glow 3.6s ease-in-out infinite;
}
.cool-sheen {
  animation: cool-sweep 4.8s ease-in-out infinite;
}
.cool-sparkle {
  transform-box: fill-box;
  transform-origin: center;
  animation: cool-twinkle 3.2s ease-in-out infinite;
}
.sparkle-two {
  animation-delay: -0.9s;
}
.sparkle-three {
  animation-delay: -1.8s;
}
@keyframes cool-glow {
  0%,
  100% {
    opacity: 0.65;
  }
  50% {
    opacity: 1;
  }
}
@keyframes cool-sweep {
  0%,
  18% {
    transform: translateX(-15px);
    opacity: 0;
  }
  28% {
    opacity: 0.85;
  }
  58% {
    transform: translateX(75px);
    opacity: 0.85;
  }
  68%,
  100% {
    transform: translateX(75px);
    opacity: 0;
  }
}
@keyframes cool-twinkle {
  0%,
  100% {
    opacity: 0.55;
    transform: scale(0.8);
  }
  50% {
    opacity: 1;
    transform: scale(1.08);
  }
}
@media (prefers-reduced-motion: reduce) {
  .cool-halo,
  .cool-sheen,
  .cool-sparkle {
    animation: none;
  }
  .cool-sheen {
    transform: translateX(25px);
    opacity: 0.35;
  }
}
@media print {
  .cool-halo,
  .cool-sheen,
  .cool-sparkle {
    animation: none;
  }
  .cool-sheen {
    transform: translateX(25px);
    opacity: 0.35;
  }
}
</style>
