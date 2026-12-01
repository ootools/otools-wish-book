<script setup lang="ts">
import {
  computed,
  provide,
  watch,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
} from "vue";
import { playDeduct, playRedeem, playStick, unlockAudio } from "./audio";
import RuleSettings from "./components/RuleSettings.vue";
import HistoryPage from "./components/HistoryPage.vue";
import StatisticsPage from "./components/StatisticsPage.vue";
import CertificatePage from "./components/CertificatePage.vue";
import { availableByType } from "./model";
import { emptyCounts } from "./stickers";
import type { OperationTarget, RewardPayload, OperationResult } from "./types";
import CoverPage from "./components/CoverPage.vue";
import KidsSettings from "./components/KidsSettings.vue";
import LoginPrompt from "./components/LoginPrompt.vue";
import RedeemSheet from "./components/RedeemSheet.vue";
import RewardSheet from "./components/RewardSheet.vue";
import StarBook from "./components/StarBook.vue";
import WishList from "./components/WishList.vue";
import { hostApiVersion, openLoginSettings } from "./host";
import {
  activeChild,
  dismissLoginPrompt,
  initialize,
  loginPrompt,
  reward,
  deduct as deductOperation,
  redeem,
  setStorageMode,
  storageMode,
  state,
  status,
  lastError,
  currentTarget,
  setActivePage,
  saveStatus,
  retryPersist,
  flushPersist,
  exportPendingChanges,
  hasBookConflict,
  hasUnmergedBranches,
  reopenAfterConflict,
} from "./store";

import { navigationKey, type View } from "./navigation";

const view = ref<View>("cover");
const bookRef = ref<InstanceType<typeof StarBook> | null>(null);
const rewardOpen = ref(false);
const rewardMode = ref<"reward" | "deduct">("reward");
const redeemId = ref("");
const sheetTarget = ref<OperationTarget | null>(null);
const redeemChildId = ref("");
const historySticker = ref("");
const redeemChild = computed(() =>
  state.value.children.find((c) => c.id === redeemChildId.value),
);
const redeemBalance = computed(() =>
  redeemChild.value ? availableByType(redeemChild.value) : emptyCounts(),
);
watch(status, (s) => {
  if (s !== "ready") {
    rewardOpen.value = false;
    redeemId.value = "";
  }
});
provide(navigationKey, { view, go: chooseView });
function openHistory(id?: string) {
  historySticker.value = id || "";
  view.value = "history";
}
function chooseView(id: View) {
  if (id === "history") historySticker.value = "";
  view.value = id;
}
function openRedeem(id: string) {
  redeemId.value = id;
  redeemChildId.value = activeChild.value.id;
}
const toast = ref("");
const redeemWish = computed(() =>
  state.value.wishes.find((wish) => wish.id === redeemId.value),
);

let retryTimer: ReturnType<typeof setTimeout> | null = null;
let loginWatchTimer: ReturnType<typeof setInterval> | null = null;

const stopLoginWatch = (): void => {
  if (loginWatchTimer) {
    clearInterval(loginWatchTimer);
    loginWatchTimer = null;
  }
};

/** 部分 webview 切回来不触发 focus，点过「去设置登录」后用轮询兜底。 */
const startLoginWatch = (): void => {
  stopLoginWatch();
  loginWatchTimer = setInterval(() => {
    void initialize().then(() => {
      if (status.value !== "login") {
        stopLoginWatch();
      }
    });
  }, 1500);
};

/** 从设置页登录回来后自动重试，用户无需再点一次。 */
const retryOnReturn = (): void => {
  if (status.value !== "login") {
    return;
  }
  if (retryTimer) {
    clearTimeout(retryTimer);
  }
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (status.value === "login") {
      void initialize();
    }
  }, 500);
};

const onVisibilityChange = (): void => {
  if (document.visibilityState === "visible") retryOnReturn();
  else void flushPersist();
};

onMounted(() => {
  void initialize();
  window.addEventListener("focus", retryOnReturn);
  window.addEventListener("pagehide", flushPersist);
  window.speechSynthesis?.getVoices();
  document.addEventListener("visibilitychange", onVisibilityChange);
});

onBeforeUnmount(() => {
  window.removeEventListener("focus", retryOnReturn);
  window.removeEventListener("pagehide", flushPersist);
  window.speechSynthesis?.cancel();
  document.removeEventListener("visibilitychange", onVisibilityChange);
  if (retryTimer) {
    clearTimeout(retryTimer);
  }
  stopLoginWatch();
});

const notify = (message: string): void => {
  toast.value = message;
  setTimeout(() => {
    if (toast.value === message) {
      toast.value = "";
    }
  }, 2600);
};

const goLogin = async (): Promise<void> => {
  if (hostApiVersion() < 6) {
    notify("当前宿主版本不支持自动跳转，请手动打开 OTools 设置 → 账号页登录");
    return;
  }
  try {
    await openLoginSettings();
    startLoginWatch();
    notify("已打开设置 → 账号页，登录后回到这里会自动继续");
  } catch (error) {
    notify(
      `打开设置失败：${error instanceof Error ? error.message : String(error)}`,
    );
  }
};

const retryInitialize = async (): Promise<void> => {
  dismissLoginPrompt();
  await initialize();
};

const backToLocal = async (): Promise<void> => {
  stopLoginWatch();
  dismissLoginPrompt();
  await setStorageMode("local");
  notify("已切换到本机模式，无需登录");
};

const openSheet = async (mode: "reward" | "deduct"): Promise<void> => {
  if (view.value !== "book") {
    view.value = "book";
    await nextTick();
  }
  sheetTarget.value = currentTarget();
  rewardMode.value = mode;
  rewardOpen.value = true;
};

const openReward = (): Promise<void> => openSheet("reward");
const openDeduct = (): Promise<void> => openSheet("deduct");

function showOperation(result: OperationResult, target: OperationTarget): void {
  const child = activeChild.value;
  if (child.id !== target.childId || !result.event) return;
  const pageId = result.items.some((i) => i.pageId === target.pageId)
    ? target.pageId
    : result.items[0]?.pageId;
  const index = child.pages.findIndex((p) => p.id === pageId);
  if (index >= 0) setActivePage(index);
  void nextTick(() => {
    if (activeChild.value.id === target.childId)
      bookRef.value?.showOperation(result.event!);
  });
}
async function finishLocalOperation(): Promise<boolean> {
  if (storageMode.value === "cloud") return true;
  await flushPersist();
  if (status.value !== "ready" || storageMode.value !== "local") return false;
  if (saveStatus.value.state === "error") {
    notify("操作尚未保存，请处理保存提示");
    return false;
  }
  return true;
}
const stick = async (payload: RewardPayload): Promise<void> => {
  unlockAudio();
  const target = sheetTarget.value;
  if (!rewardOpen.value || !target) return;
  const result = reward(target, payload);
  if (!result.ok) {
    notify(result.error || "奖励失败");
    return;
  }
  rewardOpen.value = false;
  if (storageMode.value === "local" && !(await finishLocalOperation())) return;
  playStick(result.items.length);
  showOperation(result, target);
  toast.value = "";
};
const deduct = async (payload: RewardPayload): Promise<void> => {
  unlockAudio();
  const target = sheetTarget.value;
  if (!rewardOpen.value || !target) return;
  const result = deductOperation(target, payload);
  if (!result.ok) {
    notify(result.error || "扣除失败");
    return;
  }
  rewardOpen.value = false;
  if (storageMode.value === "local" && !(await finishLocalOperation())) return;
  playDeduct();
  showOperation(result, target);
  toast.value = "";
};
const confirmRedeem = async (): Promise<void> => {
  unlockAudio();
  const wish = redeemWish.value;
  if (!wish) return;
  const result = redeem(wish.id, redeemChildId.value);
  if (!result.ok) {
    notify(result.error || "兑换失败");
    return;
  }
  redeemId.value = "";
  if (storageMode.value === "local" && !(await finishLocalOperation())) return;
  playRedeem();
  view.value = "book";
  await nextTick();
  bookRef.value?.animate(result.items, "redeem");
  notify(
    `「${wish.name}」已兑换，使用 ${result.items.length} 颗贴纸（共 ${new Set(result.items.map((i) => i.pageId)).size} 页）`,
  );
};
</script>

<template>
  <div class="passbook">
    <div class="holes"><i v-for="n in 9" :key="n" /></div>

    <div v-if="status === 'loading'" class="center-state">
      <svg class="big"><use href="#ic-star" /></svg>
      <h2>正在打开心愿存折…</h2>
    </div>

    <div v-else-if="status === 'login'" class="center-state">
      <svg class="big"><use href="#ic-flower" /></svg>
      <h2>云端存档需要先登录</h2>
      <p>当前选择了云端模式。也可以切回本机模式，无需登录即可使用。</p>
      <p v-if="lastError" class="err">{{ lastError }}</p>
      <div class="login-actions">
        <button class="btn secondary" type="button" @click="backToLocal()">
          改用本机模式
        </button>
        <button class="btn secondary" type="button" @click="retryInitialize()">
          重试
        </button>
        <button class="btn" type="button" @click="goLogin()">去设置登录</button>
      </div>
    </div>

    <div v-else-if="status === 'error'" class="center-state">
      <h2>暂时无法打开存档</h2>
      <p class="err">{{ lastError }}</p>
      <button class="btn" @click="retryInitialize">重试打开</button>
      <button
        v-if="storageMode === 'local'"
        class="btn secondary"
        @click="setStorageMode('cloud')"
      >
        改用原云端模式
      </button>
      <template v-if="hasBookConflict">
        <button class="btn secondary" @click="exportPendingChanges">
          导出待保存修改
        </button>
        <button class="btn secondary" @click="reopenAfterConflict">
          放弃待保存修改并重新读取
        </button>
      </template>
    </div>
    <template v-else>
      <div
        v-if="storageMode === 'local' && hasUnmergedBranches"
        class="save-error"
        role="status"
      >
        <span
          >部分流水来自未合并的分支，或尚未同步完整。这些流水不计入当前余额。</span
        >
        <button class="chip" @click="exportPendingChanges">
          导出未合并记录
        </button>
        <button class="chip" @click="retryInitialize">重新读取</button>
      </div>
      <div
        v-if="saveStatus.state === 'error'"
        :inert="rewardOpen || !!redeemWish"
        class="save-error"
        role="alert"
      >
        <span>{{ saveStatus.error }}</span>
        <template v-if="hasBookConflict">
          <button class="chip" @click="exportPendingChanges">
            导出待保存修改
          </button>
          <button class="chip" @click="reopenAfterConflict">
            放弃待保存修改并重新读取
          </button>
        </template>
        <button v-else class="chip" @click="retryPersist">重试保存</button>
      </div>
      <CoverPage
        :inert="rewardOpen || !!redeemWish"
        v-if="view === 'cover'"
        @open="view = 'book'"
        @kids="view = 'kids'"
        @wishes="view = 'wishes'"
        @reward="openReward"
      />
      <StarBook
        :inert="rewardOpen || !!redeemWish"
        v-else-if="view === 'book'"
        ref="bookRef"
        @cover="view = 'cover'"
        @reward="openReward"
        @deduct="openDeduct"
        @wishes="view = 'wishes'"
        @kids="view = 'kids'"
        @history="openHistory"
      />
      <KidsSettings v-else-if="view === 'kids'" @back="view = 'book'" />
      <WishList
        :inert="rewardOpen || !!redeemWish"
        v-else-if="view === 'wishes'"
        @back="view = 'book'"
        @redeem="openRedeem"
      />
      <RuleSettings v-else-if="view === 'rules'" @back="view = 'book'" />
      <HistoryPage
        v-else-if="view === 'history'"
        :sticker-id="historySticker"
        @back="view = 'book'"
      />
      <StatisticsPage v-else-if="view === 'statistics'" @back="view = 'book'" />
      <CertificatePage
        v-else-if="view === 'certificate'"
        @back="view = 'book'"
      />

      <RewardSheet
        v-if="rewardOpen && sheetTarget"
        :target="sheetTarget"
        :mode="rewardMode"
        @close="rewardOpen = false"
        @stick="stick"
        @deduct="deduct"
      />
      <RedeemSheet
        v-if="redeemWish && redeemChild"
        :wish="redeemWish"
        :available="redeemBalance"
        :child-name="redeemChild.name"
        @close="redeemId = ''"
        @confirm="confirmRedeem"
      />
    </template>

    <LoginPrompt
      v-if="loginPrompt"
      :message="loginPrompt.message"
      :detail="loginPrompt.detail"
      @open-settings="goLogin"
      @retry="retryInitialize"
      @use-local="backToLocal"
      @dismiss="dismissLoginPrompt"
    />

    <div v-if="toast" class="toast">{{ toast }}</div>
  </div>
</template>

<style scoped>
.login-actions {
  display: flex;
  gap: 10px;
  margin-top: 4px;
}
.toast {
  position: absolute;
  left: 50%;
  bottom: 82px;
  transform: translateX(-50%);
  z-index: 40;
  background: rgba(107, 58, 74, 0.92);
  color: #fff;
  font-size: 12px;
  border-radius: var(--r-pill);
  padding: 9px 16px;
  box-shadow: 0 6px 18px rgba(107, 58, 74, 0.25);
}
</style>
