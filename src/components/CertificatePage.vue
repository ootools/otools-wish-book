<script setup lang="ts">
import SaveIndicator from "./SaveIndicator.vue";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { state, activeChild, saveCertificate } from "../store";
import { STICKERS } from "../stickers";
import { earnedCount } from "../statistics";
import {
  presetCertificate,
  certificateEligible,
  certificateBody,
  certificateCss,
  certificateHtml,
} from "../certificates";
import { certificateDesign } from "../certificate-art";
import { downloadText } from "../export";
import ChildPicker from "./ChildPicker.vue";
const emit = defineEmits<{ (e: "back"): void }>();
const config = ref(
  state.value.certificate
    ? { ...state.value.certificate }
    : presetCertificate("month"),
);
const message = ref("");
const count = computed(() =>
  earnedCount(
    state.value.history,
    activeChild.value.id,
    config.value.start,
    config.value.end,
    config.value.type,
  ),
);
const eligible = computed(() => certificateEligible(config.value, count.value));
const body = computed(() =>
  certificateBody(config.value, activeChild.value.name, count.value),
);
const preview = computed(() =>
  certificateHtml(config.value, activeChild.value.name, count.value, {
    preview: true,
  }),
);
const design = computed(() => certificateDesign(config.value.template));
const previewFrame = ref<HTMLElement | null>(null);
const previewScale = ref(0);
let resizeObserver: ResizeObserver | undefined;
// Fit the full-size paper to the preview width without changing print layout.
const paperWidthPx = (297 * 96) / 25.4;
function fitPreview(width = previewFrame.value?.clientWidth ?? 0) {
  previewScale.value = width / paperWidthPx;
}
function fitOnResize() {
  fitPreview();
}
onMounted(() => {
  fitPreview();
  const el = previewFrame.value;
  if (el && typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(([entry]) => {
      if (entry) fitPreview(entry.contentRect.width);
    });
    resizeObserver.observe(el);
  } else {
    window.addEventListener("resize", fitOnResize);
  }
});
onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  window.removeEventListener("resize", fitOnResize);
});
function preset() {
  const saved = state.value.certificateTemplates?.[config.value.template];
  config.value = saved
    ? { ...saved }
    : presetCertificate(config.value.template);
  message.value = "";
}
function save() {
  saveCertificate(config.value);
  message.value = "奖状设置已保存";
}
function download() {
  if (!eligible.value) return;
  save();
  downloadText(
    `${activeChild.value.name}-${config.value.title}.html`,
    certificateHtml(config.value, activeChild.value.name, count.value),
    "text/html",
  );
  message.value = "已生成独立 A4 奖状，请用系统浏览器打开后打印或保存 PDF。";
}
function print() {
  if (!eligible.value) return;
  save();
  try {
    window.print();
    message.value = "若宿主未打开打印窗口，请下载 A4 奖状，用系统浏览器打印。";
  } catch {
    message.value = "此宿主不支持打印，请下载 A4 奖状后在系统浏览器中打印。";
  }
}
watch(
  () => activeChild.value.id,
  () => (message.value = ""),
);
</script>
<template>
  <div class="page certificate-page">
    <div class="page-head">
      <div>
        <div class="page-title-row">
          <h2>成长奖状</h2>
          <SaveIndicator />
        </div>
        <div class="sub">A4 横向 · 按获得星星数评选，不因兑换而失去资格</div>
      </div>
      <ChildPicker />
    </div>
    <div class="scroll-content certificate-layout">
      <div class="certificate-controls">
        <div class="field">
          <label for="cert-template">预设模板</label
          ><select
            id="cert-template"
            v-model="config.template"
            @change="preset"
          >
            <option value="month">金色荣誉 · 月度星德少年</option>
            <option value="week">蓝色星光 · 本周进步之星</option>
            <option value="custom">绿色成长 · 成长小达人</option>
          </select>
        </div>
        <div class="field">
          <label for="cert-title">奖状标题</label
          ><input id="cert-title" v-model="config.title" maxlength="20" />
        </div>
        <div class="filters certificate-period-fields">
          <label>开始日期<input v-model="config.start" type="date" /></label
          ><label>结束日期<input v-model="config.end" type="date" /></label>
        </div>
        <div class="field">
          <label for="cert-type">评选贴纸</label
          ><select id="cert-type" v-model="config.type">
            <option value="all">全部类型</option>
            <option v-for="s in STICKERS" :key="s.type" :value="s.type">
              {{ s.label }}
            </option>
          </select>
        </div>
        <div class="field">
          <label for="cert-threshold">至少获得 N 颗星</label
          ><input
            id="cert-threshold"
            v-model.number="config.threshold"
            type="number"
            min="1"
          />
        </div>
        <div class="field">
          <label for="cert-praise">表扬语</label
          ><textarea id="cert-praise" v-model="config.praise" maxlength="100" />
        </div>
        <div class="field">
          <label for="cert-issuer">颁发人</label
          ><input id="cert-issuer" v-model="config.issuer" maxlength="30" />
        </div>
        <div class="field">
          <label for="cert-date">颁发日期</label
          ><input id="cert-date" v-model="config.awardDate" type="date" />
        </div>
        <button class="chip" @click="save">保存模板设置</button>
      </div>
      <div class="certificate-preview-panel">
        <div class="eligibility" :class="{ qualified: eligible }">
          <b>{{
            eligible ? "已达标，可以颁奖" : "预览中，暂未达到颁奖条件"
          }}</b>
          <p>期间获得 {{ count }} 颗 · 标准 {{ config.threshold }} 颗</p>
        </div>
        <div class="certificate-preview-head">
          <b>{{ design.label }}</b
          ><span>A4 横向预览</span>
        </div>
        <div ref="previewFrame" class="certificate-preview">
          <iframe
            title="A4 奖状预览"
            tabindex="-1"
            :srcdoc="preview"
            :style="{ transform: `scale(${previewScale})` }"
            sandbox=""
          />
        </div>
        <p class="hint">
          打印选择 A4
          横向、无边距，关闭浏览器页眉页脚。未达标时可预览，达标后可正式打印。
        </p>
        <div class="row-actions">
          <button class="btn" :disabled="!eligible" @click="print">
            打印奖状</button
          ><button
            class="btn secondary"
            :disabled="!eligible"
            @click="download"
          >
            下载 A4 奖状
          </button>
        </div>
        <p v-if="message" role="status" class="hint">{{ message }}</p>
      </div>
    </div>
    <div class="bottom-bar">
      <button class="btn secondary" @click="emit('back')">返回存折</button>
    </div>
    <Teleport to="body">
      <div v-if="eligible" class="certificate-print-root" v-html="body" />
      <component :is="'style'">{{ certificateCss }}</component>
    </Teleport>
  </div>
</template>
