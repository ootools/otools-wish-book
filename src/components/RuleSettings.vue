<script setup lang="ts">
import AppMenu from "./AppMenu.vue";
import SaveIndicator from "./SaveIndicator.vue";
import { computed, ref } from "vue";
import { state, upsertRule, removeRule, reorderRule } from "../store";
import { MAX_OPERATION_COUNT } from "../types";
import type { RewardRule } from "../types";
import { stickerLabel } from "../stickers";
import StickerPicker from "./StickerPicker.vue";
import StickerIcon from "./StickerIcon.vue";
const emit = defineEmits<{ (e: "back"): void }>();
const search = ref(""),
  draft = ref<RewardRule | null>(null),
  deleting = ref("");
const rules = computed(() =>
  state.value.rules.filter((r) => r.name.includes(search.value)),
);
function edit(r?: RewardRule) {
  draft.value = r
    ? { ...r }
    : { id: "", name: "", type: "yellow", count: 1, enabled: true };
}
function save() {
  if (
    draft.value &&
    upsertRule({ ...draft.value, id: draft.value.id || undefined })
  )
    draft.value = null;
}
</script>
<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title-row">
          <h2>预设加星规则</h2>
          <SaveIndicator />
        </div>
        <div class="sub">所有孩子共用 · 修改规则不会改变历史记录</div>
      </div>
      <div class="header-actions">
        <button class="btn small" @click="edit()">＋ 新增规则</button
        ><AppMenu />
      </div>
    </div>
    <div class="field">
      <input
        v-model="search"
        aria-label="搜索规则"
        placeholder="搜索规则名称"
      />
    </div>
    <div class="scroll-content">
      <article v-for="r in rules" :key="r.id" class="list-card">
        <StickerIcon :type="r.type" />
        <div class="grow">
          <b>{{ r.name }}</b>
          <p class="hint">
            {{ stickerLabel(r.type) }} × {{ r.count }} ·
            {{ r.enabled ? "已启用" : "已停用" }}
          </p>
        </div>
        <div class="row-actions">
          <button
            class="chip"
            @click="upsertRule({ ...r, enabled: !r.enabled })"
          >
            {{ r.enabled ? "停用" : "启用" }}</button
          ><button class="chip" @click="edit(r)">编辑</button
          ><button
            class="chip"
            :disabled="state.rules[0].id === r.id"
            :aria-label="`上移${r.name}`"
            @click="reorderRule(r.id, -1)"
          >
            ↑</button
          ><button
            class="chip"
            :disabled="state.rules.at(-1)?.id === r.id"
            :aria-label="`下移${r.name}`"
            @click="reorderRule(r.id, 1)"
          >
            ↓</button
          ><button
            class="chip"
            @click="
              deleting === r.id
                ? (removeRule(r.id), (deleting = ''))
                : (deleting = r.id)
            "
          >
            {{ deleting === r.id ? "确认删除" : "删除" }}</button
          ><button v-if="deleting === r.id" class="chip" @click="deleting = ''">
            取消
          </button>
        </div>
      </article>
      <p v-if="!rules.length" class="hint">没有匹配的规则。</p>
    </div>
    <div class="bottom-bar">
      <button class="btn secondary" @click="emit('back')">返回存折</button>
    </div>
    <div v-if="draft" class="sheet-mask" @click.self="draft = null">
      <section class="sheet" role="dialog" aria-label="编辑加星规则">
        <h3>{{ draft.id ? "编辑规则" : "新增规则" }}</h3>
        <div class="field">
          <label for="rule-name">规则名称 / 默认原因</label
          ><input id="rule-name" v-model="draft.name" maxlength="100" />
        </div>
        <StickerPicker v-model="draft.type" />
        <div class="field">
          <label for="rule-count"
            >奖励数量（1–{{ MAX_OPERATION_COUNT }} 颗，支持跨页）</label
          ><input
            id="rule-count"
            v-model.number="draft.count"
            type="number"
            min="1"
            :max="MAX_OPERATION_COUNT"
          />
        </div>
        <label
          ><input v-model="draft.enabled" type="checkbox" /> 启用规则</label
        >
        <div class="sheet-actions">
          <button class="btn secondary" @click="draft = null">取消</button
          ><button
            class="btn"
            :disabled="
              !draft.name.trim() ||
              !Number.isInteger(draft.count) ||
              draft.count < 1 ||
              draft.count > MAX_OPERATION_COUNT
            "
            @click="save"
          >
            保存规则
          </button>
        </div>
      </section>
    </div>
  </div>
</template>
