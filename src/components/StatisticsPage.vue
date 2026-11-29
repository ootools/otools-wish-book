<script setup lang="ts">
import SaveIndicator from "./SaveIndicator.vue";
import { computed, ref, watch } from "vue";
import { state, activeChild, bookBalance } from "../store";
import { buildBuckets, periodRange, type Period } from "../statistics";
import { STICKERS, totalCounts } from "../stickers";
import type { StickerType } from "../types";
import ChildPicker from "./ChildPicker.vue";
const emit = defineEmits<{ (e: "back"): void }>();
const period = ref<Period>("day"),
  type = ref<StickerType | "all">("all"),
  range = ref(periodRange("day", 14));
watch(period, (p) => (range.value = periodRange(p, p === "day" ? 14 : 12)));
const rows = computed(() =>
  buildBuckets(state.value.history, {
    ...range.value,
    childId: activeChild.value.id,
    period: period.value,
    type: type.value,
  }),
);
const summary = computed(() =>
  rows.value.reduce(
    (s, r) => ({
      earned: s.earned + r.earned,
      deducted: s.deducted + r.deducted,
      redeemed: s.redeemed + r.redeemed,
    }),
    { earned: 0, deducted: 0, redeemed: 0 },
  ),
);
const max = computed(() =>
  Math.max(1, ...rows.value.flatMap((r) => [r.earned, r.deducted, r.redeemed])),
);
const width = computed(() => Math.max(680, rows.value.length * 60 + 60));
const series = [
  { key: "earned" as const, label: "获得", color: "#e6b13d" },
  { key: "deducted" as const, label: "扣除", color: "#dc7b83" },
  { key: "redeemed" as const, label: "兑换", color: "#8c97cf" },
];
const balance = computed(() =>
  type.value === "all"
    ? totalCounts(bookBalance.value)
    : bookBalance.value[type.value],
);
</script>
<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title-row">
          <h2>成长统计</h2>
          <SaveIndicator />
        </div>
        <div class="sub">{{ activeChild.name }} · 按真实操作时间统计</div>
      </div>
      <ChildPicker />
    </div>
    <div class="filters">
      <label
        >统计周期<select v-model="period">
          <option value="day">按天</option>
          <option value="week">按周（周一开始）</option>
          <option value="month">按月</option>
        </select></label
      ><label
        >贴纸<select v-model="type">
          <option value="all">全部类型</option>
          <option v-for="s in STICKERS" :key="s.type" :value="s.type">
            {{ s.label }}
          </option>
        </select></label
      ><label>开始日期<input v-model="range.start" type="date" /></label
      ><label>结束日期<input v-model="range.end" type="date" /></label>
    </div>
    <div class="scroll-content">
      <div class="metric-grid">
        <div>
          <b>{{ summary.earned }}</b
          ><span>获得</span>
        </div>
        <div>
          <b>{{ summary.deducted }}</b
          ><span>扣除</span>
        </div>
        <div>
          <b>{{ summary.redeemed }}</b
          ><span>兑换</span>
        </div>
        <div>
          <b>{{ summary.earned - summary.deducted }}</b
          ><span>表现净获得</span>
        </div>
        <div>
          <b>{{ balance }}</b
          ><span>当前可用余额</span>
        </div>
      </div>
      <p class="hint">
        兑换是兑现心愿，不计作表现扣分。旧档导入、删除页面与删除孩子不计入表现。趋势从升级后的操作开始统计。
      </p>
      <div class="chart-legend">
        <span v-for="s in series" :key="s.key"
          ><i :style="{ background: s.color }" />{{ s.label }}</span
        >
      </div>
      <div v-if="rows.length" class="chart-scroll">
        <svg
          :viewBox="`0 0 ${width} 280`"
          :style="{ minWidth: `${width}px` }"
          role="img"
          aria-label="星星表现柱状图；完整数据见下方明细表"
        >
          <line x1="40" y1="230" :x2="width" y2="230" stroke="#d2b5bd" />
          <g v-for="tick in [0, 1, 2, 3, 4]" :key="tick">
            <text
              x="32"
              :y="234 - tick * 50"
              text-anchor="end"
              font-size="10"
              fill="#80666e"
            >
              {{ Math.round((max * tick) / 4) }}
            </text>
            <line
              x1="40"
              :y1="230 - tick * 50"
              :x2="width"
              :y2="230 - tick * 50"
              stroke="#eadce0"
            />
          </g>
          <g v-for="(r, i) in rows" :key="r.key">
            <rect
              v-for="(s, j) in series"
              :key="s.key"
              :x="48 + i * 60 + j * 13"
              :y="230 - (r[s.key] / max) * 200"
              width="11"
              :height="(r[s.key] / max) * 200"
              rx="3"
              :fill="s.color"
            >
              <title>{{ r.key }} {{ s.label }} {{ r[s.key] }} 颗</title>
            </rect>
            <text
              :x="65 + i * 60"
              y="250"
              text-anchor="middle"
              font-size="9"
              fill="#80666e"
            >
              {{ r.key.slice(5) }}
            </text>
            <text
              v-if="i === 0 || r.key.slice(5, 7) === '01'"
              :x="65 + i * 60"
              y="266"
              text-anchor="middle"
              font-size="9"
              fill="#80666e"
            >
              {{ r.key.slice(0, 4) }}
            </text>
          </g>
        </svg>
      </div>
      <p v-else class="error-text">
        请选择有效日期范围（按天不超过 4000 天）。
      </p>
      <details class="data-details" open>
        <summary>数据明细</summary>
        <table class="data-table">
          <thead>
            <tr>
              <th>周期起始</th>
              <th>获得</th>
              <th>扣除</th>
              <th>兑换</th>
              <th>表现净获得</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in rows" :key="r.key">
              <td>{{ r.key }}</td>
              <td>{{ r.earned }}</td>
              <td>{{ r.deducted }}</td>
              <td>{{ r.redeemed }}</td>
              <td>{{ r.earned - r.deducted }}</td>
            </tr>
          </tbody>
        </table>
      </details>
    </div>
    <div class="bottom-bar">
      <button class="btn secondary" @click="emit('back')">返回存折</button>
    </div>
  </div>
</template>
