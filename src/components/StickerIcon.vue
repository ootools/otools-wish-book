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
const isDiamond = computed(() => props.type === "rainbow" && !props.grey);
const isColorful = computed(() => props.type === "colorful" && !props.grey);
const spectrum = [
  "#f64e61",
  "#ff9637",
  "#ffe143",
  "#54d47b",
  "#37dfdc",
  "#5c98ff",
  "#9c63ed",
  "#ff8cbd",
];
const foil = [
  [22, 8, 1.1, "#fff8df"],
  [26, 13, 0.8, "#ab7730"],
  [24, 17, 0.8, "#fff"],
  [16, 19, 1.25, "#fdfefe"],
  [12, 20, 0.9, "#fff1a5"],
  [30, 19, 1.3, "#fff"],
  [37, 21, 0.9, "#936d37"],
  [18, 25, 0.85, "#988875"],
  [29, 26, 0.9, "#fff0a6"],
  [15, 31, 0.8, "#fff"],
  [26, 31, 1.15, "#fff9db"],
  [32, 33, 0.9, "#8794a1"],
  [16, 37, 1.1, "#ffdf78"],
  [33, 38, 0.8, "#fff"],
] as const;
const star =
  "M24 3 30.6 16.6 45.6 18.8 34.8 29.4 37.3 44.3 24 37.3 10.7 44.3 13.2 29.4 2.4 18.8 17.4 16.6Z";
const fill = computed(() =>
  props.grey
    ? "#b7b5bd"
    : isDiamond.value
      ? `url(#${id}-gem)`
      : isColorful.value
        ? `url(#${id}-spectrum)`
        : STICKERS.find((s) => s.type === props.type)!.color,
);
</script>
<template>
  <svg
    class="sticker-icon"
    :class="{ 'is-diamond': isDiamond, 'is-colorful': isColorful }"
    viewBox="0 0 48 48"
    role="img"
    :aria-label="stickerLabel(type)"
  >
    <defs v-if="isColorful">
      <linearGradient
        :id="`${id}-spectrum`"
        class="colorful-spectrum"
        gradientUnits="userSpaceOnUse"
        x1="5"
        y1="15"
        x2="42"
        y2="32"
      >
        <stop
          v-for="(color, i) in spectrum"
          :key="color"
          :offset="i / (spectrum.length - 1)"
          :stop-color="color"
        />
      </linearGradient>
    </defs>
    <defs v-else-if="isDiamond">
      <linearGradient :id="`${id}-gem`" x1="0" y1="0" x2=".85" y2="1">
        <stop stop-color="#fffdf3" />
        <stop offset=".24" stop-color="#f6d27b" />
        <stop offset=".48" stop-color="#b78939" />
        <stop offset=".57" stop-color="#fff2b6" />
        <stop offset=".71" stop-color="#f5faff" />
        <stop offset=".87" stop-color="#a3b1c0" />
        <stop offset="1" stop-color="#eef1f6" />
      </linearGradient>
      <radialGradient :id="`${id}-halo`">
        <stop offset=".32" stop-color="#fff4d2" stop-opacity=".9" />
        <stop offset=".65" stop-color="#f7d691" stop-opacity=".52" />
        <stop offset=".84" stop-color="#e4e8ef" stop-opacity=".42" />
        <stop offset="1" stop-color="#e4e8ef" stop-opacity="0" />
      </radialGradient>
      <linearGradient :id="`${id}-edge`" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="#ffffff" />
        <stop offset=".45" stop-color="#ffe39c" />
        <stop offset="1" stop-color="#f3faff" />
      </linearGradient>
      <linearGradient :id="`${id}-shine`">
        <stop stop-color="white" stop-opacity="0" />
        <stop offset=".5" stop-color="white" stop-opacity=".9" />
        <stop offset="1" stop-color="white" stop-opacity="0" />
      </linearGradient>
      <clipPath :id="`${id}-clip`"><path :d="star" /></clipPath>
    </defs>
    <g v-if="isDiamond" class="diamond-halo" aria-hidden="true">
      <circle cx="24" cy="24" r="24" :fill="`url(#${id}-halo)`" />
      <ellipse
        cx="24"
        cy="25"
        rx="22"
        ry="13"
        transform="rotate(-28 24 25)"
        fill="none"
        stroke="#c5ab71"
        stroke-width=".55"
        stroke-dasharray="13 6 3 10"
        opacity=".5"
      />
    </g>
    <g :transform="isDiamond ? 'translate(3.36 3.36) scale(.86)' : undefined">
      <path
        :d="star"
        :fill="fill"
        :stroke="isDiamond ? '#8b6e3d' : '#7c573c'"
        :stroke-opacity="isDiamond ? 0.7 : 0.3"
        :stroke-width="isDiamond ? 2.4 : 1.5"
        stroke-linejoin="round"
      />
      <g v-if="isDiamond" aria-hidden="true">
        <path d="M24 3 24 25 17.4 16.6Z" fill="#fff" opacity=".7" />
        <path d="M24 3 30.6 16.6 24 25Z" fill="#c79b4c" opacity=".35" />
        <path d="M24 25 30.6 16.6 45.6 18.8Z" fill="#fff" opacity=".45" />
        <path d="M24 25 34.8 29.4 37.3 44.3Z" fill="#667b92" opacity=".42" />
        <path d="M24 25 37.3 44.3 24 37.3Z" fill="#f9fbff" opacity=".76" />
        <path d="M24 25 24 37.3 10.7 44.3Z" fill="#825b25" opacity=".26" />
        <path d="M24 25 13.2 29.4 2.4 18.8Z" fill="#fff" opacity=".4" />
        <path
          :d="star"
          fill="none"
          :stroke="`url(#${id}-edge)`"
          stroke-width="1.1"
          stroke-linejoin="round"
        />
        <g :clip-path="`url(#${id}-clip)`">
          <g class="diamond-confetti">
            <rect
              v-for="([x, y, size, color], i) in foil"
              :key="i"
              :x="x - size"
              :y="y - size"
              :width="size * 2"
              :height="size * 2"
              :fill="color"
              :transform="`rotate(45 ${x} ${y})`"
            />
          </g>
          <g class="diamond-sheen">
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
    <g v-if="isDiamond" class="diamond-sparkles" aria-hidden="true">
      <path
        class="diamond-sparkle sparkle-one"
        d="m39 4 1.4 4.1L44.5 9l-4.1 1.4L39 15l-1.3-4.6L33.5 9l4.2-.9Z"
        fill="#fff9dd"
        stroke="#b28a46"
        stroke-width=".65"
      />
      <path
        class="diamond-sparkle sparkle-two"
        d="m7 12 .9 2.7 2.8.8-2.8.9L7 19l-.9-2.6-2.8-.9 2.8-.8Z"
        fill="#fff"
        stroke="#c4a161"
        stroke-width=".55"
      />
      <path
        class="diamond-sparkle sparkle-three"
        d="m42 32 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z"
        fill="#efffff"
        stroke="#8999ad"
        stroke-width=".55"
      />
      <circle cx="12" cy="4" r="1" fill="#dbc586" />
      <circle cx="6" cy="34" r=".8" fill="#9eadbc" />
    </g>
  </svg>
</template>
<style scoped>
.is-diamond {
  overflow: visible;
}
.diamond-halo {
  animation: diamond-glow 3.6s ease-in-out infinite;
}
.diamond-confetti {
  animation: diamond-glitter 4s ease-in-out infinite;
}
.diamond-sheen {
  animation: diamond-sweep 4.8s ease-in-out infinite;
}
.diamond-sparkle {
  transform-box: fill-box;
  transform-origin: center;
  animation: diamond-twinkle 3.2s ease-in-out infinite;
}
.sparkle-two {
  animation-delay: -0.9s;
}
.sparkle-three {
  animation-delay: -1.8s;
}
@keyframes diamond-glow {
  0%,
  100% {
    opacity: 0.65;
  }
  50% {
    opacity: 1;
  }
}
@keyframes diamond-sweep {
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
@keyframes diamond-glitter {
  0%,
  100% {
    opacity: 0.65;
  }
  38%,
  62% {
    opacity: 1;
  }
}
@keyframes diamond-twinkle {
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
@media (prefers-reduced-motion: reduce), print {
  .diamond-halo,
  .diamond-confetti,
  .diamond-sheen,
  .diamond-sparkle {
    animation: none;
  }
  .diamond-sheen {
    transform: translateX(25px);
    opacity: 0.35;
  }
}
</style>
