<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { status, storageMode } from "../store";
import { isAvatarDataUrl, normalizeAvatar } from "../avatars";
import { attachmentUrl } from "../host";
import type { AvatarPhoto } from "../types";

const props = defineProps<{
  preset: string;
  photo?: AvatarPhoto;
  preview?: string;
  /** 内页头像可点击放大预览；封面孩子标签上的头像不可，避免和切换孩子冲突。 */
  zoomable?: boolean;
}>();
const source = ref("");
const zoomed = ref(false);
const openZoom = (): void => {
  if (props.zoomable) zoomed.value = true;
};
const closeZoom = (): void => {
  zoomed.value = false;
};
const onKeydown = (event: KeyboardEvent): void => {
  if (event.key === "Escape" && zoomed.value) closeZoom();
};
window.addEventListener("keydown", onKeydown);
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
});
const fallback = computed(() =>
  props.preset === "av-anan" ? "av-anan" : "av-doudou",
);
watch(
  [() => props.photo, () => props.preview, status, storageMode],
  ([photo, preview, saveStatus, mode], _old, onCleanup) => {
    if (!preview && photo?.kind === "attachment") {
      source.value = "";
      if (saveStatus !== "ready" || mode !== "local") return;
      let active = true;
      onCleanup(() => {
        active = false;
      });
      void attachmentUrl(photo.id).then(
        (url) => {
          if (active) source.value = url;
        },
        () => {},
      );
      return;
    }
    const image = normalizeAvatar(photo);
    source.value =
      preview && isAvatarDataUrl(preview)
        ? preview
        : saveStatus !== "ready" || !image || image.kind !== mode
          ? ""
          : image.kind === "local"
            ? image.dataUrl
            : image.kind === "cloud"
              ? image.url
              : "";
  },
  { immediate: true },
);
</script>

<template>
  <span
    class="child-avatar-image"
    :class="{ zoomable }"
    :role="zoomable ? 'button' : undefined"
    :tabindex="zoomable ? 0 : undefined"
    :aria-hidden="zoomable ? undefined : true"
    :aria-label="zoomable ? '点击放大头像' : undefined"
    :title="zoomable ? '点击放大头像' : undefined"
    @click="openZoom"
    @keydown.enter.prevent="openZoom"
    @keydown.space.prevent="openZoom"
  >
    <img
      v-if="source"
      :key="source"
      :src="source"
      :crossorigin="
        photo?.kind === 'attachment' && !preview ? 'anonymous' : undefined
      "
      alt=""
      draggable="false"
      referrerpolicy="no-referrer"
      @error="source = ''"
    />
    <svg v-else><use :href="`#${fallback}`" /></svg>
    <Teleport to="body">
      <div
        v-if="zoomable && zoomed"
        class="avatar-lightbox"
        role="dialog"
        aria-modal="true"
        aria-label="头像预览"
        @click.self="closeZoom"
      >
        <div class="avatar-lightbox-inner">
          <img
            v-if="source"
            :src="source"
            :crossorigin="
              photo?.kind === 'attachment' && !preview ? 'anonymous' : undefined
            "
            alt="头像大图"
            referrerpolicy="no-referrer"
          />
          <svg v-else><use :href="`#${fallback}`" /></svg>
        </div>
        <span class="avatar-lightbox-tip">点击空白处或按 Esc 关闭</span>
      </div>
    </Teleport>
  </span>
</template>

<style scoped>
.child-avatar-image,
img,
svg {
  display: block;
  width: 100%;
  height: 100%;
}
.child-avatar-image {
  overflow: hidden;
}
img {
  object-fit: cover;
}
.zoomable {
  cursor: zoom-in;
}
.avatar-lightbox {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  background: rgba(107, 58, 74, 0.72);
  backdrop-filter: blur(4px);
}
.avatar-lightbox-inner {
  width: min(70vmin, 480px);
  height: min(70vmin, 480px);
  overflow: hidden;
  border: 4px solid #fff;
  border-radius: 18px;
  background: var(--pink-paper);
  box-shadow: 0 20px 60px rgba(60, 20, 35, 0.4);
}
.avatar-lightbox-inner img {
  object-fit: contain;
  background: #fff;
}
.avatar-lightbox-tip {
  color: #fff;
  font-size: 12px;
  opacity: 0.85;
}
</style>
