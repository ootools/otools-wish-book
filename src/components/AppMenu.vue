<script setup lang="ts">
import {
  inject,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useId,
  watch,
} from "vue";
import { navigation, navigationKey, type View } from "../navigation";
import { soundEnabled, setSoundEnabled, unlockAudio } from "../audio";
import { exportBackup, initialize, storageMode } from "../store";
const context = inject(navigationKey)!;
const root = ref<HTMLElement | null>(null),
  trigger = ref<HTMLButtonElement | null>(null),
  panel = ref<HTMLElement | null>(null);
const open = ref(false),
  position = ref({ top: "0px", left: "0px", maxHeight: "300px" });
const id = useId();
function items() {
  return Array.from(
    panel.value?.querySelectorAll<HTMLElement>('[role^="menuitem"]') || [],
  );
}
function place() {
  if (!open.value) return;
  const rect = trigger.value?.getBoundingClientRect();
  if (!rect) return;
  const width = Math.min(224, window.innerWidth - 24);
  const height = Math.min(
    panel.value?.scrollHeight || 360,
    window.innerHeight - 24,
  );
  const top = Math.max(
    12,
    Math.min(rect.bottom + 8, window.innerHeight - height - 12),
  );
  position.value = {
    top: `${top}px`,
    left: `${Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12))}px`,
    maxHeight: `${Math.max(0, window.innerHeight - top - 12)}px`,
  };
}
function close(restore = false) {
  open.value = false;
  if (restore) trigger.value?.focus();
}
async function show(last = false) {
  open.value = true;
  await nextTick();
  place();
  const choices = items();
  (last ? choices.at(-1) : choices[0])?.focus();
}
function toggle() {
  if (open.value) close(true);
  else void show();
}
function go(view: View) {
  close();
  context.go(view);
  void nextTick(() => {
    document
      .querySelector<HTMLButtonElement>('[aria-label="打开功能菜单"]')
      ?.focus();
  });
}
function sound() {
  setSoundEnabled(!soundEnabled.value);
  if (soundEnabled.value) unlockAudio();
  close(true);
}
function reload() {
  close(true);
  void initialize();
}
function backup() {
  void exportBackup();
  close(true);
}
function keydown(event: KeyboardEvent) {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    close(true);
    return;
  }
  if (event.key === "Tab") {
    close(true);
    return;
  }
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  const choices = items();
  const index = choices.indexOf(document.activeElement as HTMLElement);
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? choices.length - 1
        : event.key === "ArrowDown"
          ? (index + 1) % choices.length
          : (index - 1 + choices.length) % choices.length;
  choices[next]?.focus();
}
function outside(event: Event) {
  const target = event.target as Node;
  if (!root.value?.contains(target) && !panel.value?.contains(target)) close();
}
function onScroll(event: Event) {
  if (!panel.value?.contains(event.target as Node)) place();
}
function focusOutside(event: FocusEvent) {
  if (open.value) outside(event);
}
watch(context.view, () => close());
onMounted(() => {
  document.addEventListener("pointerdown", outside);
  document.addEventListener("focusin", focusOutside);
  window.addEventListener("resize", place);
  document.addEventListener("scroll", onScroll, true);
});
onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", outside);
  document.removeEventListener("focusin", focusOutside);
  window.removeEventListener("resize", place);
  document.removeEventListener("scroll", onScroll, true);
});
</script>
<template>
  <div ref="root" class="app-menu">
    <button
      ref="trigger"
      class="menu-trigger"
      type="button"
      aria-label="打开功能菜单"
      title="功能菜单"
      aria-haspopup="menu"
      :aria-expanded="open"
      :aria-controls="open ? id : undefined"
      @click="toggle"
      @keydown.down.prevent="show()"
      @keydown.up.prevent="show(true)"
      @keydown.esc="close(true)"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 6h16M4 12h16M4 18h16" />
      </svg>
    </button>
    <Teleport to="body">
      <div
        v-if="open"
        :id="id"
        ref="panel"
        class="app-menu-panel"
        role="menu"
        aria-label="功能菜单"
        :style="position"
        @keydown="keydown"
      >
        <button
          v-for="item in navigation"
          :key="item.id"
          type="button"
          role="menuitem"
          tabindex="-1"
          :aria-current="context.view.value === item.id ? 'page' : undefined"
          @click="go(item.id)"
        >
          {{ item.label }}
        </button>
        <div class="menu-separator" role="separator" />
        <button
          v-if="storageMode === 'local'"
          type="button"
          role="menuitem"
          tabindex="-1"
          @click="reload"
        >
          重新读取本机存档
        </button>
        <button type="button" role="menuitem" tabindex="-1" @click="backup">
          导出备份
        </button>
        <button
          type="button"
          role="menuitemcheckbox"
          tabindex="-1"
          :aria-checked="soundEnabled"
          @click="sound"
        >
          {{ soundEnabled ? "🔊 音效开" : "🔇 音效关" }}
        </button>
      </div>
    </Teleport>
  </div>
</template>
