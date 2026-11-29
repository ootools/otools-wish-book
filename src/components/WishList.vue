<script setup lang="ts">
import SaveIndicator from "./SaveIndicator.vue";
import { computed, ref } from "vue";
import {
  state,
  bookBalance,
  upsertWish,
  removeWish,
  activeChild,
} from "../store";
import { STICKERS, emptyCounts, totalCounts } from "../stickers";
import type { Wish } from "../types";
import StickerIcon from "./StickerIcon.vue";
import ChildPicker from "./ChildPicker.vue";
const emit = defineEmits<{
  (e: "back"): void;
  (e: "redeem", id: string): void;
}>();
const editing = ref(false),
  editingId = ref(""),
  name = ref(""),
  icon = ref("ic-gift"),
  requirements = ref({ ...emptyCounts(), yellow: 10 }),
  deleting = ref("");
const valid = computed(
  () =>
    !!name.value.trim() &&
    totalCounts(requirements.value) > 0 &&
    Object.values(requirements.value).every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ),
);
function edit(w?: Wish) {
  editing.value = true;
  editingId.value = w?.id || "";
  name.value = w?.name || "";
  icon.value = w?.icon || "ic-gift";
  requirements.value = {
    ...emptyCounts(),
    ...(w?.requirements || { yellow: 10 }),
  };
}
function save() {
  if (
    valid.value &&
    upsertWish({
      id: editingId.value || undefined,
      name: name.value,
      icon: icon.value,
      requirements: requirements.value,
    })
  )
    editing.value = false;
}
const ready = (w: Wish) =>
  !w.done &&
  STICKERS.every(
    (s) => bookBalance.value[s.type] >= (w.requirements[s.type] || 0),
  );
</script>
<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title-row">
          <h2>心愿清单</h2>
          <SaveIndicator />
        </div>
        <div class="sub">
          使用 {{ activeChild.name }} 整本存折的可用贴纸兑换
        </div>
      </div>
      <button class="btn small page-add-action" @click="edit()">
        ＋ 新增心愿</button
      ><ChildPicker />
    </div>
    <div class="scroll-content wish-grid">
      <article v-for="w in state.wishes" :key="w.id" class="wish-card">
        <div class="wish-icon">
          <svg><use :href="`#${w.icon}`" /></svg>
        </div>
        <div class="wish-body">
          <h4>
            {{ w.name }} <span v-if="w.done" class="done-seal">已兑换</span>
          </h4>
          <div class="requirements">
            <div
              v-for="s in STICKERS.filter(
                (s) => (w.requirements[s.type] || 0) > 0,
              )"
              :key="s.type"
            >
              <StickerIcon :type="s.type" /><span
                >{{ s.label }} {{ w.requirements[s.type] }} 颗</span
              ><small
                v-if="!w.done"
                :class="{
                  'error-text':
                    bookBalance[s.type] < (w.requirements[s.type] || 0),
                }"
                >{{
                  bookBalance[s.type] >= (w.requirements[s.type] || 0)
                    ? "已满足"
                    : `还差 ${(w.requirements[s.type] || 0) - bookBalance[s.type]} 颗`
                }}</small
              >
            </div>
          </div>
          <div class="row-actions">
            <button
              v-if="!w.done"
              class="btn small"
              :disabled="!ready(w)"
              @click="emit('redeem', w.id)"
            >
              兑换心愿</button
            ><button v-if="!w.done" class="chip" @click="edit(w)">编辑</button
            ><button
              class="chip"
              @click="
                deleting === w.id
                  ? (removeWish(w.id), (deleting = ''))
                  : (deleting = w.id)
              "
            >
              {{ deleting === w.id ? "确认删除" : "删除" }}</button
            ><button
              v-if="deleting === w.id"
              class="chip"
              @click="deleting = ''"
            >
              取消
            </button>
          </div>
        </div>
      </article>
      <p v-if="!state.wishes.length" class="hint">写下第一个心愿吧。</p>
    </div>
    <div class="bottom-bar">
      <button class="btn secondary" @click="emit('back')">返回存折</button>
    </div>
    <div v-if="editing" class="sheet-mask" @click.self="editing = false">
      <section class="sheet" role="dialog" aria-label="编辑心愿">
        <h3>{{ editingId ? "编辑心愿" : "新增心愿" }}</h3>
        <div class="field">
          <label for="wish-name">心愿名称</label
          ><input id="wish-name" v-model="name" maxlength="40" />
        </div>
        <div class="field">
          <label>兑换组合（0 表示不需要）</label>
          <div v-for="s in STICKERS" :key="s.type" class="requirement-input">
            <StickerIcon :type="s.type" /><label :for="`need-${s.type}`">{{
              s.label
            }}</label
            ><input
              :id="`need-${s.type}`"
              v-model.number="requirements[s.type]"
              type="number"
              min="0"
              max="99999"
            />
          </div>
        </div>
        <div class="sheet-actions">
          <button class="btn secondary" @click="editing = false">取消</button
          ><button class="btn" :disabled="!valid" @click="save">
            保存心愿
          </button>
        </div>
      </section>
    </div>
  </div>
</template>
