<script setup lang="ts">
import {
  computed,
  watch,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
} from "vue";
import {
  playDeduct,
  playRedeem,
  playStick,
  unlockAudio,
  soundEnabled,
  setSoundEnabled,
} from "./audio";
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
  state,
  status,
  lastError,
  currentTarget,
  setActivePage,
  saveStatus,
  retryPersist,
  exportBackup,
  flushPersist,
} from "./store";

type View =
  | "cover"
  | "book"
  | "kids"
  | "wishes"
  | "rules"
  | "history"
  | "statistics"
  | "certificate";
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
const navigation: { id: View; label: string }[] = [
  { id: "book", label: "存折" },
  { id: "wishes", label: "心愿" },
  { id: "rules", label: "规则" },
  { id: "history", label: "日志" },
  { id: "statistics", label: "统计" },
  { id: "certificate", label: "奖状" },
];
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
const stick = (payload: RewardPayload): void => {
  unlockAudio();
  if (!rewardOpen.value || !sheetTarget.value) return;
  const result = reward(sheetTarget.value, payload);
  if (!result.ok) {
    notify(result.error || "奖励失败");
    return;
  }
  rewardOpen.value = false;
  playStick(result.items.length);
  showOperation(result, sheetTarget.value);
  notify(
    `已贴上 ${result.items.length} 颗星星，共 ${new Set(result.items.map((i) => i.pageId)).size} 页`,
  );
};
const deduct = (payload: RewardPayload): void => {
  unlockAudio();
  if (!rewardOpen.value || !sheetTarget.value) return;
  const result = deductOperation(sheetTarget.value, payload);
  if (!result.ok) {
    notify(result.error || "扣除失败");
    return;
  }
  rewardOpen.value = false;
  playDeduct();
  showOperation(result, sheetTarget.value);
  notify(
    `已扣除 ${result.items.length} 颗星星，共 ${new Set(result.items.map((i) => i.pageId)).size} 页`,
  );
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
    </div>
    <template v-else>
      <header :inert="rewardOpen || !!redeemWish" class="app-toolbar">
        <nav class="app-nav" aria-label="功能导航">
          <button
            v-for="item in navigation"
            :key="item.id"
            class="chip"
            :class="{ active: view === item.id }"
            @click="chooseView(item.id)"
          >{{ item.label }}</button>
        </nav>
        <div class="toolbar-actions">
          <span
            class="save-indicator"
            :class="{ saving: saveStatus.state === 'saving', failed: saveStatus.state === 'error' }"
            role="status"
            :title="saveStatus.state === 'error' ? saveStatus.error : '存折自动保存'"
            :aria-label="saveStatus.state === 'saving' ? '正在保存' : saveStatus.state === 'error' ? '保存失败' : '已保存'"
          ><i aria-hidden="true" /><span class="save-label">{{ saveStatus.state === 'saving' ? '保存中' : saveStatus.state === 'error' ? '保存失败' : '已保存' }}</span></span>
          <button class="chip backup-button" aria-label="导出完整备份" title="导出完整 JSON 备份" @click="exportBackup">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4" /></svg>
            导出备份
          </button>
          <button class="chip sound-toggle" :aria-pressed="soundEnabled" @click="setSoundEnabled(!soundEnabled)">
            {{ soundEnabled ? "🔊 音效开" : "🔇 音效关" }}
          </button>
        </div>
      </header>
      <div v-if="saveStatus.state === 'error'" :inert="rewardOpen || !!redeemWish" class="save-error" role="alert">
        <span>{{ saveStatus.error }}</span>
        <button class="chip" @click="retryPersist">重试保存</button>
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
