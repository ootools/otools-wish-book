<script setup lang="ts">
import AppMenu from "./AppMenu.vue";
import { state, setActiveChild } from "../store";
</script>
<template>
  <div class="header-actions">
    <label class="child-picker"
      >孩子
      <select
        aria-label="选择孩子"
        :value="state.activeId"
        @change="setActiveChild(($event.target as HTMLSelectElement).value)"
      >
        <option v-for="c in state.children" :key="c.id" :value="c.id">
          {{ c.name }}
        </option>
      </select></label
    >
    <AppMenu />
  </div>
</template>
