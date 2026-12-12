<script setup lang="ts">
import ChildAvatar from "./ChildAvatar.vue";
import SaveIndicator from "./SaveIndicator.vue";
import { computed, ref, watch, onBeforeUnmount, nextTick } from "vue";
import { playFlip } from "../audio";
import { speakTotal } from "../speech";
import { STICKERS, stickerLabel, totalCounts } from "../stickers";
import {
  activeChild,
  activePage,
  addPage,
  pageIndex,
  removePage,
  setActivePage,
  bookTotal,
  bookBalance,
  state,
  status,
} from "../store";
import type { StickerItem, HistoryEvent } from "../types";
import StickerIcon from "./StickerIcon.vue";
import ChildPicker from "./ChildPicker.vue";
const emit = defineEmits<{
  (e: "cover"): void;
  (e: "reward"): void;
  (e: "deduct"): void;
  (e: "wishes"): void;
  (e: "kids"): void;
  (e: "history", id?: string): void;
}>();
const flights = ref<
  { id: string; type: StickerItem["type"]; style: Record<string, string> }[]
>([]);
const animated = ref<number[]>([]),
  animation = ref(""),
  confirming = ref(false),
  speechError = ref("");
const operation = ref<HistoryEvent | null>(null);
const operationPages = computed(() => {
  if (!operation.value || operation.value.childId !== activeChild.value.id)
    return [];
  const counts = new Map<string, number>();
  for (const item of operation.value.items)
    counts.set(item.pageId, (counts.get(item.pageId) || 0) + 1);
  return [...counts].flatMap(([id, count]) => {
    const page = activeChild.value.pages.find((p) => p.id === id);
    return page ? [{ id, title: page.title, count }] : [];
  });
});
let animationVersion = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
function clearAnimation() {
  animationVersion++;
  if (timer) clearTimeout(timer);
  animated.value = [];
  flights.value = [];
}
function clearOperation() {
  operation.value = null;
  clearAnimation();
}
watch(() => activeChild.value.id, clearOperation);
watch(state, clearOperation);
watch(
  () => state.value.history.at(-1)?.id,
  (id) => {
    if (operation.value && id !== operation.value.id) clearOperation();
  },
);
watch(status, (s) => {
  if (s !== "ready") clearOperation();
});
watch(
  () => activeChild.value.id + activePage.value.id,
  () => {
    clearAnimation();
    confirming.value = false;
    speechError.value = "";
    if (operation.value?.childId === activeChild.value.id)
      animate(operation.value.items, operation.value.action, false);
  },
);
function animate(
  items: StickerItem[],
  action: HistoryEvent["action"],
  fly = true,
) {
  const version = ++animationVersion;
  const target = activeChild.value.id + activePage.value.id;
  animated.value = items
    .filter((i) => i.pageId === activePage.value.id)
    .map((i) => i.slotIndex);
  animation.value = action;
  if (timer) clearTimeout(timer);
  const clearAfter =
    action === "reward" && fly ? 700 + animated.value.length * 60 : 1000;
  timer = setTimeout(() => {
    animated.value = [];
    flights.value = [];
  }, clearAfter);
  if (action === "reward" && fly)
    void nextTick(() => {
      if (
        version !== animationVersion ||
        target !== activeChild.value.id + activePage.value.id
      )
        return;
      const from = document
        .querySelector(".reward-trigger")
        ?.getBoundingClientRect();
      if (!from) return;
      const x = from.left + from.width / 2,
        y = from.top + from.height / 2;
      flights.value = items
        .filter((i) => i.pageId === activePage.value.id)
        .flatMap((item, order) => {
          const rect = document
            .querySelectorAll(".star-slot")
            [item.slotIndex]?.getBoundingClientRect();
          if (!rect) return [];
          return [
            {
              id: item.stickerId,
              type: item.type,
              style: {
                left: `${x}px`,
                top: `${y}px`,
                "--tx": `${rect.left + rect.width / 2 - x}px`,
                "--ty": `${rect.top + rect.height / 2 - y}px`,
                animationDelay: `${order * 60}ms`,
              },
            },
          ];
        });
    });
}
function showOperation(event: HistoryEvent) {
  if (event.childId !== activeChild.value.id) return;
  operation.value = event;
  animate(event.items, event.action);
}
function viewOperationPage(id: string) {
  const index = activeChild.value.pages.findIndex((p) => p.id === id);
  if (index < 0) return;
  if (index === pageIndex.value && operation.value)
    animate(operation.value.items, operation.value.action, false);
  else setActivePage(index);
}
defineExpose({ animate, showOperation });
onBeforeUnmount(() => {
  if (timer) clearTimeout(timer);
});
function flip(i: number) {
  playFlip();
  setActivePage(i);
}
function remove() {
  if (confirming.value) {
    removePage(pageIndex.value);
    confirming.value = false;
  } else confirming.value = true;
}
function speak() {
  speechError.value = speakTotal(activeChild.value.name, bookTotal.value)
    ? ""
    : "未找到中文本地语音，请在系统语音设置安装中文语音后重试。";
}
</script>
<template>
  <div class="page book-page">
    <div class="page-head">
      <div class="avatar">
        <ChildAvatar
          :preset="activeChild.avatar"
          :photo="activeChild.avatarPhoto"
          zoomable
        />
      </div>
      <div>
        <div class="page-title-row">
          <h2>{{ activeChild.name }}的存折</h2>
          <SaveIndicator />
        </div>
        <div class="sub">每一颗星，都有成长的故事</div>
      </div>
      <ChildPicker />
    </div>
    <div class="page-strip" aria-label="存折页">
      <button class="chip" @click="emit('cover')">‹ 封面</button
      ><button
        v-for="(p, i) in activeChild.pages"
        :key="p.id"
        class="chip"
        :class="{ active: i === pageIndex }"
        @click="flip(i)"
      >
        {{ p.title }}</button
      ><button
        class="chip"
        @click="
          addPage();
          playFlip();
        "
      >
        ＋ 加页</button
      ><button
        class="chip"
        :disabled="activeChild.pages.length <= 1"
        @click="remove"
      >
        {{ confirming ? "确认删除本页（日志保留）" : "删除本页" }}</button
      ><button v-if="confirming" class="chip" @click="confirming = false">
        取消
      </button>
    </div>
    <div class="book-layout">
      <div class="grid-wrap book-main">
        <div class="grid-top">
          <b>第 {{ pageIndex + 1 }} / {{ activeChild.pages.length }} 页</b
          ><span>点击贴纸追溯历史</span>
        </div>
        <div class="star-grid">
          <button
            v-for="(slot, i) in activePage.slots"
            :key="`${activePage.id}-${i}`"
            class="star-slot"
            :class="[
              {
                filled: slot.state !== 'empty',
                redeemed: slot.state === 'redeemed',
                'just-stuck': animated.includes(i) && animation === 'reward',
                'just-redeemed': animated.includes(i) && animation === 'redeem',
                'just-deducted': animated.includes(i) && animation === 'deduct',
              },
            ]"
            :aria-label="
              slot.state === 'empty'
                ? `第 ${i + 1} 槽，空槽`
                : `第 ${i + 1} 槽，${stickerLabel(slot.type || 'yellow')}，${slot.note || '贴星'}，${slot.state === 'redeemed' ? '已兑换' : '可用'}`
            "
            :title="slot.note"
            @click="slot.state !== 'empty' && emit('history', slot.stickerId)"
          >
            <span v-if="slot.state === 'empty'" class="slot-no">{{
              i + 1
            }}</span
            ><StickerIcon
              v-else
              :type="slot.type"
              :grey="slot.state === 'redeemed'"
            /><span v-if="slot.state === 'redeemed'" class="slot-seal"
              >已兑换</span
            >
          </button>
        </div>
        <p class="hint">
          奖励从当前页起跨页处理、空槽不足自动加页；扣除与兑换从末页末槽往前处理，只扣所选颜色，完成后整本贴纸自动往前排齐、不留空位。
        </p>
      </div>
      <aside class="side-card">
        <div class="count-big">
          <div class="num">
            <StickerIcon />{{ bookTotal
            }}<button
              class="speaker-button"
              aria-label="播报星星总数"
              title="用本地语音播报"
              @click="speak"
            >
              🔊
            </button>
          </div>
          <div class="cap">整本星星总数 · 含已兑换</div>
          <div class="hint">可兑换余额 {{ totalCounts(bookBalance) }} 颗</div>
          <p v-if="speechError" role="status" class="error-text">
            {{ speechError }}
          </p>
        </div>
        <div class="balance-list">
          <div v-for="s in STICKERS" :key="s.type">
            <StickerIcon :type="s.type" /><span>{{ s.label }}</span
            ><b>{{ bookBalance[s.type] }}</b>
          </div>
        </div>
        <div class="wish-note">
          <b>我的心愿</b>
          <p>{{ activeChild.hobby || "在孩子设置里写下小心愿吧" }}</p>
        </div>
        <button class="btn secondary small" @click="emit('wishes')">
          心愿清单 ›
        </button>
      </aside>
    </div>
    <div class="bottom-bar">
      <section
        v-if="operation && operationPages.length"
        class="operation-receipt"
        aria-label="本次星星操作"
      >
        <div>
          <b role="status"
            >已{{ operation.action === "reward" ? "奖励" : "扣除" }}
            {{ operation.items.length }} 颗 · 涉及
            {{ operationPages.length }} 页</b
          ><button class="chip" @click="clearOperation">收起结果</button>
        </div>
        <p class="hint">
          点击查看各页结果，不会重复{{
            operation.action === "reward" ? "加星" : "扣星"
          }}。
        </p>
        <div class="operation-pages">
          <button
            v-for="p in operationPages"
            :key="p.id"
            class="chip"
            :class="{ active: p.id === activePage.id }"
            @click="viewOperationPage(p.id)"
          >
            {{ p.title }} {{ operation.action === "reward" ? "+" : "−"
            }}{{ p.count }}
          </button>
        </div>
      </section>

      <button class="btn secondary" @click="emit('kids')">孩子设置</button
      ><button class="btn secondary" @click="emit('deduct')">－ 扣除星星</button
      ><button class="btn reward-trigger" @click="emit('reward')">
        ＋ 奖励星星
      </button>
    </div>
    <div class="flight-layer">
      <div
        v-for="flight in flights"
        :key="flight.id"
        class="flight-star"
        :style="flight.style"
      >
        <StickerIcon :type="flight.type" />
      </div>
    </div>
  </div>
</template>
