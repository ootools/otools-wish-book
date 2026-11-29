<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import type { AvatarPhoto } from "../types";
import { cropAvatar, prepareAvatarFile } from "../avatars";
import ChildAvatar from "./ChildAvatar.vue";

const props = defineProps<{
  preset: string;
  photo?: AvatarPhoto;
  image?: string | null;
  saving: boolean;
}>();
const emit = defineEmits<{
  preset: [value: string];
  image: [value: string];
  busy: [value: boolean];
}>();
const input = ref<HTMLInputElement>();
const video = ref<HTMLVideoElement>();
const camera = ref(false);
const ready = ref(false);
const loadingFile = ref(false);
const error = ref("");
let stream: MediaStream | undefined;
let generation = 0;
const stopTracks = (media?: MediaStream) =>
  media?.getTracks().forEach((track) => track.stop());

function reset() {
  generation++;
  stopTracks(stream);
  stream = undefined;
  if (video.value) video.value.srcObject = null;
  camera.value = false;
  ready.value = false;
  loadingFile.value = false;
  emit("busy", false);
}

function pickPreset(value: string) {
  reset();
  error.value = "";
  emit("preset", value);
}

function openPicker() {
  reset();
  error.value = "";
  input.value?.click();
}

async function pickFile(event: Event) {
  const control = event.target as HTMLInputElement;
  const file = control.files?.[0];
  control.value = "";
  if (!file || props.saving) return;
  reset();
  const request = generation;
  error.value = "";
  loadingFile.value = true;
  emit("busy", true);
  try {
    const image = await prepareAvatarFile(file);
    if (request === generation) emit("image", image);
  } catch (e) {
    if (request === generation)
      error.value = e instanceof Error ? e.message : "无法打开这张图片";
  } finally {
    if (request === generation) reset();
  }
}

async function openCamera() {
  reset();
  error.value = "";
  if (!navigator.mediaDevices?.getUserMedia) {
    error.value = "当前宿主不支持摄像头，请改为上传图片。";
    return;
  }
  const request = generation;
  camera.value = true;
  emit("busy", true);
  try {
    const result = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: "user",
        width: { ideal: 640 },
        height: { ideal: 480 },
      },
    });
    if (request !== generation) {
      stopTracks(result);
      return;
    }
    stream = result;
    await nextTick();
    if (request !== generation) return;
    if (!video.value) {
      reset();
      return;
    }
    video.value.srcObject = result;
    await video.value.play();
    frameReady();
  } catch (e) {
    if (request !== generation) return;
    reset();
    error.value =
      (e as DOMException | undefined)?.name === "NotAllowedError"
        ? "摄像头权限未开启。可在系统设置允许 OTools 使用摄像头，或改为上传图片。"
        : "无法开启摄像头，请检查设备，或改为上传图片。";
  }
}

function frameReady() {
  ready.value = Boolean(
    stream && video.value?.videoWidth && video.value.videoHeight,
  );
}

function capture() {
  const frame = video.value;
  if (!frame || !ready.value) return;
  try {
    emit("image", cropAvatar(frame, frame.videoWidth, frame.videoHeight));
    error.value = "";
  } catch (e) {
    error.value = e instanceof Error ? e.message : "拍照失败，请重试";
  } finally {
    reset();
  }
}

function onVisibility() {
  if (document.visibilityState === "hidden" && camera.value) reset();
}
onMounted(() => {
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", reset);
});
onBeforeUnmount(() => {
  reset();
  document.removeEventListener("visibilitychange", onVisibility);
  window.removeEventListener("pagehide", reset);
});
</script>

<template>
  <fieldset class="avatar-editor" :disabled="saving">
    <legend>头像</legend>
    <div class="avatar-choice">
      <div class="avatar-preview">
        <ChildAvatar
          :preset="preset"
          :photo="image === undefined ? photo : undefined"
          :preview="image ?? undefined"
        />
      </div>
      <div class="chips">
        <button
          class="chip"
          :class="{
            active:
              (image === null || (image === undefined && !photo)) &&
              preset === 'av-doudou',
          }"
          type="button"
          @click="pickPreset('av-doudou')"
        >
          小黄帽
        </button>
        <button
          class="chip"
          :class="{
            active:
              (image === null || (image === undefined && !photo)) &&
              preset === 'av-anan',
          }"
          type="button"
          @click="pickPreset('av-anan')"
        >
          小熊
        </button>
        <button class="chip" type="button" @click="openPicker">上传图片</button>
        <button class="chip" type="button" @click="openCamera">
          摄像头拍摄
        </button>
      </div>
    </div>
    <input
      ref="input"
      type="file"
      hidden
      accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
      @change="pickFile"
    />
    <p v-if="loadingFile" class="hint" role="status">正在处理图片…</p>
    <div v-if="camera" class="avatar-camera">
      <video
        ref="video"
        autoplay
        muted
        playsinline
        aria-label="摄像头取景"
        @loadeddata="frameReady"
        @resize="frameReady"
      />
      <div class="chips">
        <button class="chip" type="button" :disabled="!ready" @click="capture">
          拍照
        </button>
        <button class="chip" type="button" @click="reset">关闭摄像头</button>
      </div>
    </div>
    <p v-if="error" class="error-text" role="alert">{{ error }}</p>
  </fieldset>
</template>

<style scoped>
.avatar-editor {
  padding: 0;
  margin: 0;
  border: 0;
  min-width: 0;
}
.avatar-editor legend {
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 700;
}
.avatar-choice {
  display: flex;
  align-items: center;
  gap: 10px;
}
.avatar-preview {
  width: 62px;
  height: 62px;
  flex: none;
  border: 1px solid var(--pink-line);
  border-radius: 14px;
  background: #fff;
  overflow: hidden;
}
.avatar-camera {
  display: grid;
  justify-items: start;
  gap: 8px;
}
.avatar-camera video {
  display: block;
  width: min(100%, 180px);
  aspect-ratio: 1;
  object-fit: cover;
  border-radius: 14px;
  background: #352a30;
}
</style>
