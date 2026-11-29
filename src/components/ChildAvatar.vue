<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { status, storageMode } from "../store";
import { isAvatarDataUrl, normalizeAvatar } from "../avatars";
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
  ([photo, preview, saveStatus, mode]) => {
    const image = normalizeAvatar(photo);
    source.value =
      preview && isAvatarDataUrl(preview)
        ? preview
        : saveStatus !== "ready" || !image || image.kind !== mode
          ? ""
          : image.kind === "local"
            ? image.dataUrl
            : image.url;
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
