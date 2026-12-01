<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { status, storageMode } from "../store";
import { isAvatarDataUrl, normalizeAvatar } from "../avatars";
import { attachmentUrl } from "../host";
import type { AvatarPhoto } from "../types";

const props = defineProps<{
  preset: string;
  photo?: AvatarPhoto;
  preview?: string;
}>();
const source = ref("");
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
  <span class="child-avatar-image" aria-hidden="true">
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
</style>
