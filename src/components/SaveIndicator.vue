<script setup lang="ts">
import { computed } from "vue";
import { saveStatus } from "../store";
const label = computed(() =>
  saveStatus.value.state === "saving"
    ? "保存中"
    : saveStatus.value.state === "error"
      ? "保存失败"
      : "已保存",
);
</script>
<template>
  <span
    class="save-indicator"
    :class="{
      saving: saveStatus.state === 'saving',
      failed: saveStatus.state === 'error',
    }"
    role="status"
    :title="saveStatus.state === 'error' ? saveStatus.error : '存折自动保存'"
    :aria-label="label"
    ><i aria-hidden="true" /><span class="save-label">{{ label }}</span></span
  >
</template>
